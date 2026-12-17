/**
 * gestureFeatures.ts
 *
 * Shared feature extraction, handedness resolution, and scale/aspect canonicalization
 * used consistently across visionWorker, main-thread fallback, and dtwWorker.
 */

import type { Category, NormalizedLandmark } from "@mediapipe/tasks-vision";

export const FEATURE_DIM = 106;
export const CANONICAL_DIM = 99;
export const LEGACY_ASPECT_RATIO = 4 / 3;

const POSE_UPPER_BODY_INDICES = [11, 12, 13, 14, 15, 16]; // shoulders, elbows, wrists
const POSE_HEAD_INDICES = [0, 2, 5, 9, 10]; // nose, eyes, mouth corners

export interface HolisticResult {
  pose: NormalizedLandmark[] | null;
  leftHand: NormalizedLandmark[] | null;
  rightHand: NormalizedLandmark[] | null;
}

export interface CanonicalFrame {
  vec: Float32Array;
  hasL: boolean;
  hasR: boolean;
}

function mirrorDistanceSq(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = (1.0 - a.x) - (1.0 - b.x);
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Resolve MediaPipe HandLandmarker outputs into physical left/right hands matching
 * our selfie-mirrored template layout:
 *   - leftHand  -> slot [22:64]  (-X side, pose wrist 15)
 *   - rightHand -> slot [64:106] (+X side, pose wrist 16)
 *
 * Uses visible pose wrists when separated to prevent handedness flips on back-of-hand frames,
 * falling back to selfie-inverted MediaPipe category labels and left-to-right mirrored X order.
 */
export function resolvePhysicalHands(
  landmarks: NormalizedLandmark[][] | undefined,
  handednesses: Category[][] | undefined,
  pose: NormalizedLandmark[] | null
): { leftHand: NormalizedLandmark[] | null; rightHand: NormalizedLandmark[] | null } {
  let leftHand: NormalizedLandmark[] | null = null;
  let rightHand: NormalizedLandmark[] | null = null;

  if (!landmarks || landmarks.length === 0) {
    return { leftHand, rightHand };
  }

  const hasSeparatedPoseWrists =
    pose !== null &&
    pose.length >= 17 &&
    (pose[15].visibility ?? 1) >= 0.35 &&
    (pose[16].visibility ?? 1) >= 0.35 &&
    mirrorDistanceSq(pose[15], pose[16]) > 0.01; // > 0.10 normalized distance apart

  if (landmarks.length === 2) {
    const h0 = landmarks[0];
    const h1 = landmarks[1];
    if (hasSeparatedPoseWrists && pose) {
      const costDirect = mirrorDistanceSq(h0[0], pose[15]) + mirrorDistanceSq(h1[0], pose[16]);
      const costSwapped = mirrorDistanceSq(h0[0], pose[16]) + mirrorDistanceSq(h1[0], pose[15]);
      if (costDirect <= costSwapped) {
        leftHand = h0;
        rightHand = h1;
      } else {
        leftHand = h1;
        rightHand = h0;
      }
      return { leftHand, rightHand };
    }

    const c0 = handednesses?.[0]?.[0]?.categoryName;
    const c1 = handednesses?.[1]?.[0]?.categoryName;
    if (c0 === "Right" && c1 === "Left") {
      leftHand = h0;
      rightHand = h1;
    } else if (c0 === "Left" && c1 === "Right") {
      rightHand = h0;
      leftHand = h1;
    } else {
      // Fallback if categories tie: left-hand slot sits at smaller mirrored X
      const mx0 = 1.0 - h0[0].x;
      const mx1 = 1.0 - h1[0].x;
      if (mx0 <= mx1) {
        leftHand = h0;
        rightHand = h1;
      } else {
        leftHand = h1;
        rightHand = h0;
      }
    }
    return { leftHand, rightHand };
  }

  // Single detected hand
  const hand = landmarks[0];
  if (hasSeparatedPoseWrists && pose) {
    const dL = mirrorDistanceSq(hand[0], pose[15]);
    const dR = mirrorDistanceSq(hand[0], pose[16]);
    if (dL < dR) leftHand = hand;
    else rightHand = hand;
    return { leftHand, rightHand };
  }

  // MediaPipe HandLandmarker expects selfie-mirrored input; on raw unflipped frames
  // physical right hand reports as "Left" and physical left hand reports as "Right".
  const category = handednesses?.[0]?.[0]?.categoryName;
  if (category === "Right") {
    leftHand = hand;
  } else {
    rightHand = hand;
  }
  return { leftHand, rightHand };
}

/**
 * Extract a 106-D translation-invariant feature vector compatible with legacy `.npy` templates.
 * Compensates horizontal offsets to a canonical 4:3 aspect basis so portrait mobile and
 * widescreen desktop cameras produce identical normalized geometry.
 */
export function extractHolisticFeatureVector(
  result: HolisticResult,
  aspectRatio: number = LEGACY_ASPECT_RATIO
): Float32Array {
  const featureVector = new Float32Array(FEATURE_DIM);
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.2 ? aspectRatio : LEGACY_ASPECT_RATIO;
  const xAspectAdjust = safeAspect / LEGACY_ASPECT_RATIO;

  let offset = 0;

  if (result.pose && result.pose.length >= 17) {
    const midShoulderX = ((1.0 - result.pose[11].x) + (1.0 - result.pose[12].x)) / 2.0;
    const midShoulderY = (result.pose[11].y + result.pose[12].y) / 2.0;

    for (const idx of POSE_UPPER_BODY_INDICES) {
      let lx = 1.0 - result.pose[idx].x;
      let ly = result.pose[idx].y;
      const vis = result.pose[idx].visibility ?? 1.0;

      // Prefer cleaner HandLandmarker wrist over noisy Pose wrist when pose wrist visibility drops
      if (idx === 15 && vis < 0.55 && result.leftHand && result.leftHand.length >= 21) {
        lx = 1.0 - result.leftHand[0].x;
        ly = result.leftHand[0].y;
      } else if (idx === 16 && vis < 0.55 && result.rightHand && result.rightHand.length >= 21) {
        lx = 1.0 - result.rightHand[0].x;
        ly = result.rightHand[0].y;
      }

      featureVector[offset++] = (lx - midShoulderX) * xAspectAdjust;
      featureVector[offset++] = ly - midShoulderY;
    }

    for (const idx of POSE_HEAD_INDICES) {
      featureVector[offset++] = ((1.0 - result.pose[idx].x) - midShoulderX) * xAspectAdjust;
      featureVector[offset++] = result.pose[idx].y - midShoulderY;
    }
  } else {
    offset += 22;
  }

  // Slot 1 [22:64]: Physical Left Hand (Python left_hand block)
  if (result.leftHand && result.leftHand.length >= 21) {
    const wristX = 1.0 - result.leftHand[0].x;
    const wristY = result.leftHand[0].y;
    for (let i = 0; i < 21; i++) {
      featureVector[offset++] = ((1.0 - result.leftHand[i].x) - wristX) * xAspectAdjust;
      featureVector[offset++] = result.leftHand[i].y - wristY;
    }
  } else {
    offset += 42;
  }

  // Slot 2 [64:106]: Physical Right Hand (Python right_hand block)
  if (result.rightHand && result.rightHand.length >= 21) {
    const wristX = 1.0 - result.rightHand[0].x;
    const wristY = result.rightHand[0].y;
    for (let i = 0; i < 21; i++) {
      featureVector[offset++] = ((1.0 - result.rightHand[i].x) - wristX) * xAspectAdjust;
      featureVector[offset++] = result.rightHand[i].y - wristY;
    }
  }

  return featureVector;
}

export function isBodyDetected(featureVector: Float32Array): boolean {
  for (let i = 0; i < featureVector.length; i++) {
    if (featureVector[i] !== 0) return true;
  }
  return false;
}

function hasNonZeroSlice(vec: Float32Array, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    if (vec[i] !== 0) return true;
  }
  return false;
}

/**
 * Convert any 106-D frame (legacy `.npy` template or live stream) into a scale-,
 * distance-, and aspect-invariant 99-D kinematic descriptor covering:
 *   [0:12]  Shoulders, elbows, wrists normalized by shoulder width (head [12:22] dropped)
 *   [12:54] Left hand 21 landmarks normalized by palm size
 *   [54:96] Right hand 21 landmarks normalized by palm size
 *   [96:99] Inter-hand relative vector (dx, dy, euclidean distance) / shoulder width
 */
export function canonicalize106Frame(
  f: Float32Array,
  sourceAspect: number = LEGACY_ASPECT_RATIO
): CanonicalFrame {
  const vec = new Float32Array(CANONICAL_DIM);
  const lshX = f[0] * sourceAspect;
  const lshY = f[1];
  const rshX = f[2] * sourceAspect;
  const rshY = f[3];
  const hasPose = f[0] !== 0 || f[2] !== 0 || f[1] !== 0 || f[3] !== 0;

  if (hasPose) {
    const sw = Math.max(0.08, Math.hypot(rshX - lshX, rshY - lshY));
    for (let i = 0; i < 6; i++) {
      vec[i * 2] = (f[i * 2] * sourceAspect) / sw;
      vec[i * 2 + 1] = f[i * 2 + 1] / sw;
    }
    const dx = ((f[10] - f[8]) * sourceAspect) / sw;
    const dy = (f[11] - f[9]) / sw;
    vec[96] = dx;
    vec[97] = dy;
    vec[98] = Math.hypot(dx, dy);
  }

  const hasL = hasNonZeroSlice(f, 22, 64);
  if (hasL) {
    const palmL = Math.max(0.02, Math.hypot(f[22 + 18] * sourceAspect, f[22 + 19]));
    for (let i = 0; i < 21; i++) {
      vec[12 + i * 2] = (f[22 + i * 2] * sourceAspect) / palmL;
      vec[12 + i * 2 + 1] = f[22 + i * 2 + 1] / palmL;
    }
  }

  const hasR = hasNonZeroSlice(f, 64, 106);
  if (hasR) {
    const palmR = Math.max(0.02, Math.hypot(f[64 + 18] * sourceAspect, f[64 + 19]));
    for (let i = 0; i < 21; i++) {
      vec[54 + i * 2] = (f[64 + i * 2] * sourceAspect) / palmR;
      vec[54 + i * 2 + 1] = f[64 + i * 2 + 1] / palmR;
    }
  }

  return { vec, hasL, hasR };
}

/**
 * Weighted canonical distance between two frames.
 * Prioritizes hand finger shape over noisy torso/elbow movement and applies a clean
 * constant penalty for single- vs. two-hand mismatches without exploding Euclidean norms.
 */
export function canonicalFrameDistance(a: CanonicalFrame, b: CanonicalFrame): number {
  let sPose = 0;
  let sHandL = 0;
  let sHandR = 0;
  let sInter = 0;

  for (let i = 0; i < 12; i++) {
    const d = a.vec[i] - b.vec[i];
    sPose += d * d;
  }
  if (a.hasL && b.hasL) {
    for (let i = 12; i < 54; i++) {
      const d = a.vec[i] - b.vec[i];
      sHandL += d * d;
    }
  }
  if (a.hasR && b.hasR) {
    for (let i = 54; i < 96; i++) {
      const d = a.vec[i] - b.vec[i];
      sHandR += d * d;
    }
  }
  for (let i = 96; i < 99; i++) {
    const d = a.vec[i] - b.vec[i];
    sInter += d * d;
  }

  let score = 0.35 * Math.sqrt(sPose / 12) + 0.15 * Math.sqrt(sInter / 3);
  if (a.hasL && b.hasL) score += Math.sqrt(sHandL / 42);
  else if (a.hasL !== b.hasL) score += 0.6;

  if (a.hasR && b.hasR) score += Math.sqrt(sHandR / 42);
  else if (a.hasR !== b.hasR) score += 0.6;

  return score;
}
