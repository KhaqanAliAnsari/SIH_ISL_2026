/**
 * visionWorker.ts
 *
 * Dedicated Web Worker for MediaPipe PoseLandmarker (full) + HandLandmarker inference.
 * Offloads landmark tracking off the main UI thread with rate-decoupled pose (~10 FPS),
 * full-rate hands (~30 FPS), One-Euro jitter filtering, and pose-assisted handedness resolution.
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
  LEGACY_ASPECT_RATIO,
  createLandmarkerPair,
  extractHolisticFeatureVector,
  resolvePhysicalHands,
  type HolisticResult,
} from "./holisticLandmarker";
import { HolisticLandmarkSmoother } from "./oneEuroFilter";

const POSE_STRIDE = 3; // Shoulders/elbows change slowly (~10 FPS) while hands run at full FPS

let poseLandmarker: PoseLandmarker | null = null;
let handLandmarker: HandLandmarker | null = null;
let lastTimestamp = 0;
let lastPoseLandmarks: NormalizedLandmark[] | null = null;
let poseFrameCounter = 0;
const smoother = new HolisticLandmarkSmoother();

self.onmessage = async (e: MessageEvent) => {
  const { id, type, payload } = e.data;

  try {
    switch (type) {
      case "INIT": {
        const { wasmUrl, poseModelUrl, handModelUrl } = payload;
        const t0 = performance.now();

        console.log(`[VisionWorker] Initializing FilesetResolver with wasmUrl: ${wasmUrl}`);
        const vision = await FilesetResolver.forVisionTasks(wasmUrl, true);
        let activeDelegate: "GPU" | "CPU" = "GPU";
        const canvasOption = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1) : undefined;

        try {
          [poseLandmarker, handLandmarker] = await createLandmarkerPair(
            vision, poseModelUrl, handModelUrl, "GPU", canvasOption
          );
        } catch (gpuError) {
          console.warn("[VisionWorker] GPU initialization failed; falling back to CPU:", gpuError);
          activeDelegate = "CPU";
          [poseLandmarker, handLandmarker] = await createLandmarkerPair(
            vision, poseModelUrl, handModelUrl, "CPU", canvasOption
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

          if (poseFrameCounter % POSE_STRIDE === 0 || !lastPoseLandmarks) {
            const poseResult = poseLandmarker.detectForVideo(bitmap as any, now);
            const rawPose = poseResult.landmarks?.length ? poseResult.landmarks[0] : null;
            lastPoseLandmarks = smoother.smoothPose(rawPose, now);
          }
          poseFrameCounter++;

          const handResult = handLandmarker.detectForVideo(bitmap as any, now);
          const resolved = resolvePhysicalHands(
            handResult.landmarks,
            handResult.handednesses,
            lastPoseLandmarks
          );

          const result: HolisticResult = {
            pose: lastPoseLandmarks,
            leftHand: smoother.smoothLeftHand(resolved.leftHand, now),
            rightHand: smoother.smoothRightHand(resolved.rightHand, now),
          };

          const resolvedAspect =
            aspectRatio ?? (bitmap.width && bitmap.height ? bitmap.width / bitmap.height : LEGACY_ASPECT_RATIO);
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
        if (poseLandmarker) {
          poseLandmarker.close();
          poseLandmarker = null;
        }
        if (handLandmarker) {
          handLandmarker.close();
          handLandmarker = null;
        }
        lastTimestamp = 0;
        lastPoseLandmarks = null;
        poseFrameCounter = 0;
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
