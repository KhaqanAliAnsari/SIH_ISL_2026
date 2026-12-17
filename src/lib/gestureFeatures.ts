/**
 * gestureFeatures.ts
 *
 * Shared feature extraction, handedness resolution, and rotation/scale/aspect-invariant
 * kinematic conversion across visionWorker, main-thread fallback, and dtwWorker.
 *
 * Note on `.npy` corpus provenance:
 *   The 150 bundled templates in `public/templates/` were captured in browser JS at 16:9
 *   (`1280x720`) with `HandLandmarker` mapping `"Left" -> slot1 [22:64]` and
 *   `"Right" -> slot2 [64:106]`. All live extractions normalize into that exact `16:9`
 *   isotropic coordinate space so old `.npy` templates and new site recordings align 1:1.
 */

import type { Category, NormalizedLandmark } from "@mediapipe/tasks-vision";

export const FEATURE_DIM = 106;
export const TEMPLATE_ASPECT_RATIO = 16 / 9;
export const HAND_COORD_DIM = 42;
export const HAND_SHAPE_DIM = 21;
export const ARMS_DIM = 12;
export const INTER_DIM = 3;

const POSE_UPPER_BODY_INDICES = [11, 12, 13, 14, 15, 16]; // shoulders, elbows, wrists
const POSE_HEAD_INDICES = [0, 2, 5, 9, 10]; // nose, eyes, mouth corners
const FINGER_TIPS = [4, 8, 12, 16, 20];
const FINGER_MCPS = [2, 5, 9, 13, 17];
const FINGER_PIPS = [3, 6, 10, 14, 18];

export interface HolisticResult {
  pose: NormalizedLandmark[] | null;
  leftHand: NormalizedLandmark[] | null;
  rightHand: NormalizedLandmark[] | null;
}

export interface CanonicalFrame {
  arms: Float32Array;     // 12 dims: shoulders, elbows, wrists / shoulderWidth
  inter: Float32Array;    // 3 dims: (dx, dy, dist) between wrists / shoulderWidth
  lhCoords: Float32Array; // 42 dims: left hand normalized by palm size
  lhShape: Float32Array;  // 21 dims: rotation-invariant finger lengths, spreads, curls + palm axis
  rhCoords: Float32Array; // 42 dims: right hand normalized by palm size
  rhShape: Float32Array;  // 21 dims: rotation-invariant finger lengths, spreads, curls + palm axis
  hasL: boolean;
  hasR: boolean;
  lResting: boolean;
  rResting: boolean;
}

function mirrorDistanceSq(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = (1.0 - a.x) - (1.0 - b.x);
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Resolve MediaPipe HandLandmarker outputs into physical mirrored-space slots:
 *   - leftHand  -> slot [22:64]  (-X side, pose wrist 15)
 *   - rightHand -> slot [64:106] (+X side, pose wrist 16)
 *
 * Uses visible pose wrists when separated to avoid handedness flips on tricky angles,
 * and falls back to `@mediapipe/tasks-vision` native unflipped handedness (`"Left"` / `"Right"`),
 * matching the `150` bundled `.npy` templates.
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
    mirrorDistanceSq(pose[15], pose[16]) > 0.01;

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
    if (c0 === "Left" && c1 === "Right") {
      leftHand = h0;
      rightHand = h1;
    } else if (c0 === "Right" && c1 === "Left") {
      rightHand = h0;
      leftHand = h1;
    } else {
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

  const hand = landmarks[0];
  if (hasSeparatedPoseWrists && pose) {
    const dL = mirrorDistanceSq(hand[0], pose[15]);
    const dR = mirrorDistanceSq(hand[0], pose[16]);
    if (dL < dR) leftHand = hand;
    else rightHand = hand;
    return { leftHand, rightHand };
  }

  const category = handednesses?.[0]?.[0]?.categoryName;
  if (category === "Left") {
    leftHand = hand;
  } else if (category === "Right") {
    rightHand = hand;
  } else {
    const midShoulderX =
      pose && pose.length >= 13
        ? ((1.0 - pose[11].x) + (1.0 - pose[12].x)) / 2.0
        : 0.5;
    if (1.0 - hand[0].x < midShoulderX) leftHand = hand;
    else rightHand = hand;
  }
  return { leftHand, rightHand };
}

/**
 * Extract a 106-D translation-invariant feature vector compatible with `.npy` templates.
 * Scales horizontal deltas into the `16:9` template aspect basis so portrait Android
 * WebView and landscape desktop cameras produce matching geometry.
 */
export function extractHolisticFeatureVector(
  result: HolisticResult,
  aspectRatio: number = TEMPLATE_ASPECT_RATIO
): Float32Array {
  const featureVector = new Float32Array(FEATURE_DIM);
  const safeAspect =
    Number.isFinite(aspectRatio) && aspectRatio > 0.2 ? aspectRatio : TEMPLATE_ASPECT_RATIO;
  const xAspectAdjust = safeAspect / TEMPLATE_ASPECT_RATIO;

  let offset = 0;

  if (result.pose && result.pose.length >= 17) {
    const midShoulderX = ((1.0 - result.pose[11].x) + (1.0 - result.pose[12].x)) / 2.0;
    const midShoulderY = (result.pose[11].y + result.pose[12].y) / 2.0;

    for (const idx of POSE_UPPER_BODY_INDICES) {
      let lx = 1.0 - result.pose[idx].x;
      let ly = result.pose[idx].y;
      const vis = result.pose[idx].visibility ?? 1.0;

      // Prefer cleaner HandLandmarker wrist over noisy Pose wrist whenever hand is tracked
      if (idx === 15 && vis < 0.7 && result.leftHand && result.leftHand.length >= 21) {
        lx = 1.0 - result.leftHand[0].x;
        ly = result.leftHand[0].y;
      } else if (idx === 16 && vis < 0.7 && result.rightHand && result.rightHand.length >= 21) {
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

  // Slot 1 [22:64]: Left Hand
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

  // Slot 2 [64:106]: Right Hand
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

function extractHandBlocks(
  f: Float32Array,
  off: number,
  aspect: number
): { coords: Float32Array; shape: Float32Array } {
  const coords = new Float32Array(HAND_COORD_DIM);
  const shape = new Float32Array(HAND_SHAPE_DIM);

  const palmX = f[off + 18] * aspect;
  const palmY = f[off + 19];
  const palm = Math.max(0.02, Math.hypot(palmX, palmY));

  for (let i = 0; i < 21; i++) {
    coords[i * 2] = (f[off + i * 2] * aspect) / palm;
    coords[i * 2 + 1] = f[off + i * 2 + 1] / palm;
  }

  let s = 0;
  // 5 fingertip-to-wrist distances (roll-invariant extension)
  for (const t of FINGER_TIPS) {
    shape[s++] = Math.hypot(coords[t * 2], coords[t * 2 + 1]);
  }
  // 5 fingertip-to-MCP distances (curl invariant to roll)
  for (let k = 0; k < 5; k++) {
    const t = FINGER_TIPS[k];
    const m = FINGER_MCPS[k];
    shape[s++] = Math.hypot(
      coords[t * 2] - coords[m * 2],
      coords[t * 2 + 1] - coords[m * 2 + 1]
    );
  }
  // 4 adjacent fingertip spread distances
  for (let k = 0; k < 4; k++) {
    const a = FINGER_TIPS[k];
    const b = FINGER_TIPS[k + 1];
    shape[s++] = Math.hypot(
      coords[b * 2] - coords[a * 2],
      coords[b * 2 + 1] - coords[a * 2 + 1]
    );
  }
  // 5 finger curl cosines (MCP->PIP vs PIP->TIP)
  for (let k = 0; k < 5; k++) {
    const m = FINGER_MCPS[k];
    const p = FINGER_PIPS[k];
    const t = FINGER_TIPS[k];
    const v1x = coords[p * 2] - coords[m * 2];
    const v1y = coords[p * 2 + 1] - coords[m * 2 + 1];
    const v2x = coords[t * 2] - coords[p * 2];
    const v2y = coords[t * 2 + 1] - coords[p * 2 + 1];
    const d1 = Math.max(1e-4, Math.hypot(v1x, v1y));
    const d2 = Math.max(1e-4, Math.hypot(v2x, v2y));
    shape[s++] = (v1x * v2x + v1y * v2y) / (d1 * d2);
  }
  // 2 palm axis unit vector (preserves up vs down sign distinction like good vs bad)
  shape[s++] = palmX / palm;
  shape[s++] = palmY / palm;

  return { coords, shape };
}

/**
 * Convert any 106-D frame (`.npy` template or live stream) into a scale-, tilt-, and
 * aspect-normalized canonical representation covering arms, inter-hand distance, and both hands.
 */
export function canonicalize106Frame(
  f: Float32Array,
  sourceAspect: number = TEMPLATE_ASPECT_RATIO
): CanonicalFrame {
  const arms = new Float32Array(ARMS_DIM);
  const inter = new Float32Array(INTER_DIM);
  const hasPose = f[0] !== 0 || f[2] !== 0 || f[1] !== 0 || f[3] !== 0;

  if (hasPose) {
    const sw = Math.max(0.08, Math.hypot((f[2] - f[0]) * sourceAspect, f[3] - f[1]));
    for (let i = 0; i < 6; i++) {
      arms[i * 2] = (f[i * 2] * sourceAspect) / sw;
      arms[i * 2 + 1] = f[i * 2 + 1] / sw;
    }
    const dx = ((f[10] - f[8]) * sourceAspect) / sw;
    const dy = (f[11] - f[9]) / sw;
    inter[0] = dx;
    inter[1] = dy;
    inter[2] = Math.hypot(dx, dy);
  }

  const hasL = hasNonZeroSlice(f, 22, 64);
  const hasR = hasNonZeroSlice(f, 64, 106);

  const l = hasL
    ? extractHandBlocks(f, 22, sourceAspect)
    : { coords: new Float32Array(HAND_COORD_DIM), shape: new Float32Array(HAND_SHAPE_DIM) };
  const r = hasR
    ? extractHandBlocks(f, 64, sourceAspect)
    : { coords: new Float32Array(HAND_COORD_DIM), shape: new Float32Array(HAND_SHAPE_DIM) };

  return {
    arms,
    inter,
    lhCoords: l.coords,
    lhShape: l.shape,
    rhCoords: r.coords,
    rhShape: r.shape,
    hasL,
    hasR,
    lResting: hasPose && arms[9] > 1.0,
    rResting: hasPose && arms[11] > 1.0,
  };
}

function huberRms(a: Float32Array, b: Float32Array, cap: number): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.min(cap, Math.abs(a[i] - b[i]));
    s += d * d;
  }
  return Math.sqrt(s / a.length);
}

function rmsDiff(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s / a.length);
}

function handDistance(
  c1: Float32Array,
  s1: Float32Array,
  c2: Float32Array,
  s2: Float32Array
): number {
  return 0.24 * rmsDiff(c1, c2) + 0.76 * rmsDiff(s1, s2);
}

/**
 * Asymmetric canonical frame distance (`a` = live query frame, `b` = template frame):
 *   - Uses Huber clipping on pose arms so occluded elbows/wrists cannot drown hand signal.
 *   - Only compares inter-hand distance when both frames actively detect two hands.
 *   - Strongly penalizes missing a required template hand, while gently tolerating an
 *     extra resting non-signing hand visible in live frame.
 */
export function canonicalFrameDistance(a: CanonicalFrame, b: CanonicalFrame): number {
  let score = 0.14 * huberRms(a.arms, b.arms, 0.65);

  if (a.hasL && a.hasR && b.hasL && b.hasR) {
    score += 0.14 * huberRms(a.inter, b.inter, 0.8);
  }

  if (a.hasL && b.hasL) {
    score += handDistance(a.lhCoords, a.lhShape, b.lhCoords, b.lhShape);
  } else if (!a.hasL && b.hasL) {
    score += 0.65;
  } else if (a.hasL && !b.hasL) {
    score += a.lResting ? 0.03 : 0.14;
  }

  if (a.hasR && b.hasR) {
    score += handDistance(a.rhCoords, a.rhShape, b.rhCoords, b.rhShape);
  } else if (!a.hasR && b.hasR) {
    score += 0.65;
  } else if (a.hasR && !b.hasR) {
    score += a.rResting ? 0.03 : 0.14;
  }

  return score;
}
