/**
 * visionWorker.ts
 *
 * Dedicated Web Worker for MediaPipe PoseLandmarker + HandLandmarker inference.
 * Runs both pose and hands on every frame (`POSE_STRIDE = 1`) to avoid shoulder staircase
 * lag and One-Euro filter resets, while restoring `self.ModuleFactory` across sequential
 * task instantiations and GPU -> CPU fallbacks.
 */

if (typeof (self as any).document === "undefined") {
  (self as any).document = {
    createElement: (tag: string) => {
      if (tag === "canvas" && typeof OffscreenCanvas !== "undefined") {
        return new OffscreenCanvas(1, 1);
      }
      return {
        getContext: () => null,
        style: {},
        addEventListener: () => {},
        removeEventListener: () => {},
      };
    },
    body: {
      appendChild: () => {},
      removeChild: () => {},
    },
  };
}

import {
  HandLandmarker,
  PoseLandmarker,
  FilesetResolver,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import {
  TEMPLATE_ASPECT_RATIO,
  createLandmarkerPair,
  extractHolisticFeatureVector,
  resolvePhysicalHands,
  type HolisticResult,
} from "./holisticLandmarker";
import { HolisticLandmarkSmoother } from "./oneEuroFilter";

let poseLandmarker: PoseLandmarker | null = null;
let handLandmarker: HandLandmarker | null = null;
let lastTimestamp = 0;
let cachedModuleFactory: unknown = null;
const smoother = new HolisticLandmarkSmoother();

function hasWorkerWebGL(): boolean {
  if (typeof OffscreenCanvas === "undefined") return false;
  try {
    const probe = new OffscreenCanvas(1, 1);
    return Boolean(probe.getContext("webgl2") || probe.getContext("webgl"));
  } catch {
    return false;
  }
}

async function ensureModuleFactory(wasmLoaderPath: string): Promise<void> {
  if ((self as any).ModuleFactory) {
    cachedModuleFactory = (self as any).ModuleFactory;
    return;
  }
  if (!cachedModuleFactory && wasmLoaderPath) {
    const mod = await import(/* @vite-ignore */ wasmLoaderPath);
    cachedModuleFactory = mod?.default ?? (self as any).ModuleFactory ?? null;
  }
  if (cachedModuleFactory) {
    (self as any).ModuleFactory = cachedModuleFactory;
  }
}

self.onmessage = async (e: MessageEvent) => {
  const { id, type, payload } = e.data;

  try {
    switch (type) {
      case "INIT": {
        const { wasmUrl, poseModelUrl, handModelUrl } = payload;
        const t0 = performance.now();

        console.log(`[VisionWorker] Initializing FilesetResolver with wasmUrl: ${wasmUrl}`);
        const vision = await FilesetResolver.forVisionTasks(wasmUrl, true);
        const restoreFactory = () => ensureModuleFactory(vision.wasmLoaderPath);

        let activeDelegate: "GPU" | "CPU" = hasWorkerWebGL() ? "GPU" : "CPU";
        if (activeDelegate === "GPU") {
          try {
            [poseLandmarker, handLandmarker] = await createLandmarkerPair(
              vision, poseModelUrl, handModelUrl, "GPU", restoreFactory
            );
          } catch (gpuError) {
            console.warn("[VisionWorker] GPU initialization failed; falling back to CPU:", gpuError);
            poseLandmarker?.close();
            handLandmarker?.close();
            poseLandmarker = null;
            handLandmarker = null;
            activeDelegate = "CPU";
            [poseLandmarker, handLandmarker] = await createLandmarkerPair(
              vision, poseModelUrl, handModelUrl, "CPU", restoreFactory
            );
          }
        } else {
          console.log("[VisionWorker] WebGL unavailable in worker; initializing CPU delegate");
          [poseLandmarker, handLandmarker] = await createLandmarkerPair(
            vision, poseModelUrl, handModelUrl, "CPU", restoreFactory
          );
        }

        try {
          if (typeof OffscreenCanvas !== "undefined") {
            const dummy = new OffscreenCanvas(1, 1);
            const ctx = dummy.getContext("2d");
            if (ctx) {
              ctx.fillRect(0, 0, 1, 1);
              poseLandmarker.detectForVideo(dummy as any, 1);
              handLandmarker.detectForVideo(dummy as any, 1);
            }
          }
        } catch (warmupErr) {
          console.log("[VisionWorker] Model warmup skipped:", warmupErr);
        }

        const t1 = performance.now();
        console.log(`[VisionWorker] Models initialized (${activeDelegate}) in ${(t1 - t0).toFixed(0)}ms`);

        (self as any).postMessage({
          id,
          type: "INIT_OK",
          payload: { delegate: activeDelegate },
        });
        break;
      }

      case "DETECT_FRAME": {
        const { bitmap, timestamp, aspectRatio } = payload as {
          bitmap: ImageBitmap;
          timestamp: number;
          aspectRatio?: number;
        };

        if (!poseLandmarker || !handLandmarker) {
          bitmap.close();
          throw new Error("Models not initialized");
        }

        try {
          let now = timestamp;
          if (now <= lastTimestamp) {
            now = lastTimestamp + 1;
          }
          lastTimestamp = now;

          // Run both pose and hands on every frame to keep shoulders/arms synchronized with hands
          const poseResult = poseLandmarker.detectForVideo(bitmap as any, now);
          const rawPose: NormalizedLandmark[] | null = poseResult.landmarks?.length
            ? poseResult.landmarks[0]
            : null;
          const pose = smoother.smoothPose(rawPose, now);

          const handResult = handLandmarker.detectForVideo(bitmap as any, now);
          const resolved = resolvePhysicalHands(
            handResult.landmarks,
            handResult.handednesses,
            pose
          );

          const result: HolisticResult = {
            pose,
            leftHand: smoother.smoothLeftHand(resolved.leftHand, now),
            rightHand: smoother.smoothRightHand(resolved.rightHand, now),
          };

          const resolvedAspect =
            aspectRatio ?? (bitmap.width && bitmap.height ? bitmap.width / bitmap.height : TEMPLATE_ASPECT_RATIO);
          const featureVec = extractHolisticFeatureVector(result, resolvedAspect);

          bitmap.close();

          (self as any).postMessage(
            {
              id,
              type: "FRAME_RESULT",
              payload: { result, featureVec },
            },
            [featureVec.buffer]
          );
        } catch (detectErr) {
          bitmap.close();
          throw detectErr;
        }
        break;
      }

      case "CLOSE": {
        poseLandmarker?.close();
        handLandmarker?.close();
        poseLandmarker = null;
        handLandmarker = null;
        lastTimestamp = 0;
        smoother.reset();

        (self as any).postMessage({ id, type: "CLOSE_OK" });
        break;
      }

      default:
        throw new Error(`Unknown message type: ${type}`);
    }
  } catch (err: any) {
    console.error("[VisionWorker] Fatal error in worker:", err);
    (self as any).postMessage({
      id,
      type: "ERROR",
      payload: err?.stack || err?.message || String(err),
    });
  }
};
