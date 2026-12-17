/**
 * oneEuroFilter.ts
 *
 * Adaptive low-latency One-Euro smoothing for MediaPipe pose & hand landmarks
 * plus brief persistence across transient hand detection dropouts.
 */

import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

const DEFAULT_MIN_CUTOFF = 1.2;
const DEFAULT_BETA = 0.04;
const DEFAULT_D_CUTOFF = 1.0;
const HAND_HOLD_MS = 120;
const POSE_HOLD_MS = 120;
const RESET_GAP_MS = 1000;

function smoothingFactor(teSec: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * teSec;
  return r / (r + 1);
}

class ScalarOneEuro {
  private prevX = 0;
  private prevDx = 0;
  private prevT = -1;

  reset(): void {
    this.prevT = -1;
    this.prevDx = 0;
  }

  filter(x: number, timestampMs: number, minCutoff: number, beta: number, dCutoff: number): number {
    if (this.prevT < 0 || timestampMs - this.prevT > RESET_GAP_MS) {
      this.prevX = x;
      this.prevDx = 0;
      this.prevT = timestampMs;
      return x;
    }

    const te = Math.max(1 / 120, Math.min(0.2, (timestampMs - this.prevT) / 1000));
    const dx = (x - this.prevX) / te;
    const alphaD = smoothingFactor(te, dCutoff);
    const dxHat = alphaD * dx + (1 - alphaD) * this.prevDx;
    const cutoff = minCutoff + beta * Math.abs(dxHat);
    const alpha = smoothingFactor(te, cutoff);
    const xHat = alpha * x + (1 - alpha) * this.prevX;

    this.prevX = xHat;
    this.prevDx = dxHat;
    this.prevT = timestampMs;
    return xHat;
  }
}

class LandmarkArrayFilter {
  private filters: Array<[ScalarOneEuro, ScalarOneEuro]> = [];
  private lastLandmarks: NormalizedLandmark[] | null = null;
  private lastSeenMs = -1;

  constructor(
    private readonly count: number,
    private readonly minCutoff = DEFAULT_MIN_CUTOFF,
    private readonly beta = DEFAULT_BETA,
    private readonly dCutoff = DEFAULT_D_CUTOFF
  ) {
    for (let i = 0; i < count; i++) {
      this.filters.push([new ScalarOneEuro(), new ScalarOneEuro()]);
    }
  }

  reset(): void {
    for (const [fx, fy] of this.filters) {
      fx.reset();
      fy.reset();
    }
    this.lastLandmarks = null;
    this.lastSeenMs = -1;
  }

  update(
    landmarks: NormalizedLandmark[] | null,
    timestampMs: number,
    holdMs = 0
  ): NormalizedLandmark[] | null {
    if (!landmarks || landmarks.length < this.count) {
      if (this.lastLandmarks && this.lastSeenMs >= 0 && timestampMs - this.lastSeenMs <= holdMs) {
        return this.lastLandmarks;
      }
      if (this.lastSeenMs >= 0 && timestampMs - this.lastSeenMs > RESET_GAP_MS) {
        this.reset();
      }
      return null;
    }

    const smoothed: NormalizedLandmark[] = new Array(landmarks.length);
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      if (i < this.count) {
        const [fx, fy] = this.filters[i];
        smoothed[i] = {
          x: fx.filter(lm.x, timestampMs, this.minCutoff, this.beta, this.dCutoff),
          y: fy.filter(lm.y, timestampMs, this.minCutoff, this.beta, this.dCutoff),
          z: lm.z,
          visibility: lm.visibility,
        };
      } else {
        smoothed[i] = lm;
      }
    }

    this.lastLandmarks = smoothed;
    this.lastSeenMs = timestampMs;
    return smoothed;
  }
}

export class HolisticLandmarkSmoother {
  // Steady shoulders/elbows at rest while tracking torso shifts smoothly at full rate
  private poseFilter = new LandmarkArrayFilter(33, 0.85, 0.05);
  private leftHandFilter = new LandmarkArrayFilter(21, 1.4, 0.045);
  private rightHandFilter = new LandmarkArrayFilter(21, 1.4, 0.045);

  reset(): void {
    this.poseFilter.reset();
    this.leftHandFilter.reset();
    this.rightHandFilter.reset();
  }

  smoothPose(pose: NormalizedLandmark[] | null, timestampMs: number): NormalizedLandmark[] | null {
    return this.poseFilter.update(pose, timestampMs, POSE_HOLD_MS);
  }

  smoothLeftHand(hand: NormalizedLandmark[] | null, timestampMs: number): NormalizedLandmark[] | null {
    return this.leftHandFilter.update(hand, timestampMs, HAND_HOLD_MS);
  }

  smoothRightHand(hand: NormalizedLandmark[] | null, timestampMs: number): NormalizedLandmark[] | null {
    return this.rightHandFilter.update(hand, timestampMs, HAND_HOLD_MS);
  }
}
