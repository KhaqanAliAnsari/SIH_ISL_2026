/**
 * holisticLandmarker.ts
 *
 * Feature extraction, model asset URL resolution, topological constants, and
 * main-thread fallback for MediaPipe PoseLandmarker + HandLandmarker.
 */

import {
  PoseLandmarker,
  HandLandmarker,
  FilesetResolver,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import { Capacitor } from "@capacitor/core";
import {
  FEATURE_DIM,
  LEGACY_ASPECT_RATIO,
  extractHolisticFeatureVector,
  isBodyDetected,
  resolvePhysicalHands,
  type HolisticResult,
} from "./gestureFeatures";
import { HolisticLandmarkSmoother } from "./oneEuroFilter";

export {
  FEATURE_DIM,
  LEGACY_ASPECT_RATIO,
  extractHolisticFeatureVector,
  isBodyDetected,
  resolvePhysicalHands,
  type HolisticResult,
};

export const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

export const POSE_UPPER_BODY_CONNECTIONS: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
];

export const POSE_MODEL_FILENAME = "pose_landmarker_full.task";
export const HAND_MODEL_FILENAME = "hand_landmarker.task";
const MEDIAPIPE_WASM_VERSION = "1.0.1";
const POSE_STRIDE = 3; // Run Pose every 3rd frame (~10 FPS) while Hands run every frame (~30 FPS)

export function getWasmUrl(): string {
  if (Capacitor.isNativePlatform() || import.meta.env.VITE_LOCAL_MODELS === "true") {
    return "/models/wasm";
  }
  return `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_WASM_VERSION}/wasm`;
}

export function getModelUrl(filename: string): string {
  const localUrl = `/models/${filename}`;
  if (Capacitor.isNativePlatform() || import.meta.env.VITE_LOCAL_MODELS === "true") {
    return localUrl;
  }
  const cdnBase = "https://storage.googleapis.com/mediapipe-models";
  const cdnPaths: Record<string, string> = {
    "pose_landmarker_lite.task": `${cdnBase}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
    "pose_landmarker_full.task": `${cdnBase}/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task`,
    "hand_landmarker.task": `${cdnBase}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
  };
  return cdnPaths[filename] ?? localUrl;
}

export async function createLandmarkerPair(
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  poseModelUrl: string,
  handModelUrl: string,
  delegate: "GPU" | "CPU",
  canvasOption?: OffscreenCanvas
): Promise<[PoseLandmarker, HandLandmarker]> {
  const canvasExtra = canvasOption ? { canvas: canvasOption as any } : {};
  return Promise.all([
    PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: poseModelUrl, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
      ...canvasExtra,
    }),
    HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: handModelUrl, delegate },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.6,
      ...canvasExtra,
    }),
  ]);
}

// ─── Main Thread Fallback ──────────────────────────────────────────────
let mainPoseLandmarker: PoseLandmarker | null = null;
let mainHandLandmarker: HandLandmarker | null = null;
let mainLastTimestamp = 0;
let mainPoseFrameCounter = 0;
let mainLastPose: NormalizedLandmark[] | null = null;
const mainSmoother = new HolisticLandmarkSmoother();

export async function initMainThreadLandmarker(): Promise<void> {
  if (mainPoseLandmarker && mainHandLandmarker) return;
  console.log("[Holistic] Initializing main-thread fallback MediaPipe models...");
  const vision = await FilesetResolver.forVisionTasks(getWasmUrl());
  const poseModel = getModelUrl(POSE_MODEL_FILENAME);
  const handModel = getModelUrl(HAND_MODEL_FILENAME);

  try {
    [mainPoseLandmarker, mainHandLandmarker] = await createLandmarkerPair(
      vision, poseModel, handModel, "GPU"
    );
  } catch (gpuErr) {
    console.warn("[Holistic] Main-thread GPU delegate failed, falling back to CPU:", gpuErr);
    [mainPoseLandmarker, mainHandLandmarker] = await createLandmarkerPair(
      vision, poseModel, handModel, "CPU"
    );
  }
  console.log("[Holistic] Main-thread fallback models ready");
}

export function detectMainThread(video: HTMLVideoElement, timestamp: number): HolisticResult {
  const result: HolisticResult = { pose: null, leftHand: null, rightHand: null };
  if (!mainPoseLandmarker || !mainHandLandmarker) return result;

  let now = timestamp;
  if (now <= mainLastTimestamp) now = mainLastTimestamp + 1;
  mainLastTimestamp = now;

  try {
    if (mainPoseFrameCounter % POSE_STRIDE === 0 || !mainLastPose) {
      const poseResult = mainPoseLandmarker.detectForVideo(video, now);
      const rawPose = poseResult.landmarks?.length ? poseResult.landmarks[0] : null;
      mainLastPose = mainSmoother.smoothPose(rawPose, now);
    }
    mainPoseFrameCounter++;
    result.pose = mainLastPose;

    const handResult = mainHandLandmarker.detectForVideo(video, now);
    const { leftHand, rightHand } = resolvePhysicalHands(
      handResult.landmarks,
      handResult.handednesses,
      result.pose
    );
    result.leftHand = mainSmoother.smoothLeftHand(leftHand, now);
    result.rightHand = mainSmoother.smoothRightHand(rightHand, now);
  } catch (err) {
    console.warn("[MainThreadLandmarker] Frame dropped:", err);
  }
  return result;
}

export function closeMainThreadLandmarker(): void {
  if (mainPoseLandmarker) {
    mainPoseLandmarker.close();
    mainPoseLandmarker = null;
  }
  if (mainHandLandmarker) {
    mainHandLandmarker.close();
    mainHandLandmarker = null;
  }
  mainLastTimestamp = 0;
  mainPoseFrameCounter = 0;
  mainLastPose = null;
  mainSmoother.reset();
}
