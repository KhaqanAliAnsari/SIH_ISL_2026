/**
 * dtwWorker.ts
 *
 * Dedicated Web Worker for Dynamic Time Warping gesture classification over
 * scale- and aspect-normalized 99-D kinematic descriptors (hands + shoulders/elbows).
 *
 * Key upgrades:
 *   - Converts legacy (40, 106) `.npy` templates and live frames identically via canonicalize106Frame().
 *   - Timestamp-based resampling normalizes any live camera FPS (12-60fps) to 40-frame sequences.
 *   - Margin-aware calibrated confidence + 2-hit debounce eliminates 1-frame flicker false triggers.
 *   - Dynamically loads bundled static templates, Express `/api/templates`, and local IndexedDB overrides.
 */

import {
  CANONICAL_DIM,
  FEATURE_DIM,
  LEGACY_ASPECT_RATIO,
  canonicalFrameDistance,
  canonicalize106Frame,
  type CanonicalFrame,
} from "./gestureFeatures";
import { listCustomTemplates } from "./templateStore";

const BUFFER_SIZE = 120; // ~4s at 30fps, ~6-8s at lower mobile FPS
const RESAMPLED_LEN = 40;
const DEFAULT_THRESHOLD = 5.0; // Canonical per-frame distance × 10 (raw ~0.50)
const SAKOE_CHIBA_RADIUS = 5;
const COOLDOWN_MS = 1000;
const DEBOUNCE_WINDOW_MS = 900;
const STATIC_CLASSES = [
  "1", "2", "4", "8",
  "bad", "fine", "good", "hello", "how", "i", "morning", "no", "thank_you", "yes", "you",
];
const VARIATIONS_PER_CLASS = 10;

interface GestureVariation {
  filename: string;
  sequence: CanonicalFrame[];
}

interface GestureTemplateClass {
  name: string;
  variations: GestureVariation[];
}

interface BufferedFrame {
  canonical: CanonicalFrame;
  timestamp: number;
}

// ─── State ───────────────────────────────────────────────────────────
let templateClasses: Record<string, GestureTemplateClass> = {};
let threshold = DEFAULT_THRESHOLD;
let lastRecognitionTime = 0;
let pendingCandidate: string | null = null;
let pendingCandidateCount = 0;
let pendingCandidateAt = 0;

// ─── Timestamped Ring Buffer ─────────────────────────────────────────
const ringBuffer: Array<BufferedFrame | undefined> = new Array(BUFFER_SIZE);
let ringHead = 0;
let ringCount = 0;

const snapshotBuffer: BufferedFrame[] = new Array(BUFFER_SIZE);

// ─── Pre-allocated DTW Cost Matrix ───────────────────────────────────
const MAX_SEQ_LEN = RESAMPLED_LEN + 1;
let dtwPrevRow = new Float64Array(MAX_SEQ_LEN + 1);
let dtwCurrRow = new Float64Array(MAX_SEQ_LEN + 1);

// Candidate time windows in ms (0.8x, 1.0x, 1.2x of 40@30fps = 1333ms) × slight end shifts
const WINDOW_SPECS: Array<{ durationMs: number; endLagMs: number }> = [
  { durationMs: 1333, endLagMs: 0 },
  { durationMs: 1067, endLagMs: 0 },
  { durationMs: 1600, endLagMs: 0 },
  { durationMs: 1333, endLagMs: 220 },
  { durationMs: 1067, endLagMs: 220 },
];

// Pre-allocated resampled sequences (zero GC per match)
const resampledPool: CanonicalFrame[][] = WINDOW_SPECS.map(() =>
  Array.from({ length: RESAMPLED_LEN }, () => ({
    vec: new Float32Array(CANONICAL_DIM),
    hasL: false,
    hasR: false,
  }))
);

function parseNpy(buffer: ArrayBuffer): Float32Array[] {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(
    view.getUint8(0), view.getUint8(1), view.getUint8(2),
    view.getUint8(3), view.getUint8(4), view.getUint8(5)
  );
  if (magic !== "\x93NUMPY") {
    throw new Error("Not a valid .npy file");
  }

  const majorVersion = view.getUint8(6);
  const headerLen = majorVersion === 1 ? view.getUint16(8, true) : view.getUint32(8, true);
  const dataOffset = (majorVersion === 1 ? 10 : 12) + headerLen;

  const headerBytes = new Uint8Array(buffer, majorVersion === 1 ? 10 : 12, headerLen);
  const headerStr = new TextDecoder().decode(headerBytes);

  const shapeMatch = headerStr.match(/shape['"]\s*:\s*\(([^)]+)\)/);
  if (!shapeMatch) throw new Error("Could not parse shape from .npy header");

  const shapeParts = shapeMatch[1].split(",").map((s) => parseInt(s.trim())).filter((n) => !isNaN(n));
  const numRows = shapeParts[0] || 0;
  const numCols = shapeParts.length > 1 ? shapeParts[1] : FEATURE_DIM;

  if (numCols !== FEATURE_DIM) {
    throw new Error(`Expected ${FEATURE_DIM} features per frame, got ${numCols}`);
  }

  const floatData = new Float32Array(buffer, dataOffset, numRows * FEATURE_DIM);
  const frames: Float32Array[] = new Array(numRows);
  for (let i = 0; i < numRows; i++) {
    frames[i] = floatData.slice(i * FEATURE_DIM, (i + 1) * FEATURE_DIM);
  }
  return frames;
}

function parseClassName(filename: string): string {
  const base = filename.replace(/^reference_/, "").replace(/\.npy$/, "");
  const match = base.match(/^(.+?)_\d+$/);
  return match ? match[1] : base;
}

function resampleSequence(
  frames: CanonicalFrame[],
  targetLen: number
): CanonicalFrame[] {
  if (frames.length === targetLen) return frames;
  if (frames.length === 0) return [];
  const out: CanonicalFrame[] = new Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const pos = targetLen === 1 ? 0 : (i / (targetLen - 1)) * (frames.length - 1);
    const idx0 = Math.floor(pos);
    const idx1 = Math.min(frames.length - 1, idx0 + 1);
    const alpha = pos - idx0;
    const dst: CanonicalFrame = {
      vec: new Float32Array(CANONICAL_DIM),
      hasL: false,
      hasR: false,
    };
    interpolateCanonical(frames[idx0], frames[idx1], alpha, dst);
    out[i] = dst;
  }
  return out;
}

function interpolateCanonical(
  a: CanonicalFrame,
  b: CanonicalFrame,
  alpha: number,
  dst: CanonicalFrame
): void {
  const inv = 1 - alpha;
  // Arms [0..11] and inter-hand [96..98]
  for (let i = 0; i < 12; i++) {
    dst.vec[i] = a.vec[i] * inv + b.vec[i] * alpha;
  }
  for (let i = 96; i < 99; i++) {
    dst.vec[i] = a.vec[i] * inv + b.vec[i] * alpha;
  }

  // Never interpolate between a detected hand and zeros
  if (a.hasL && b.hasL) {
    dst.hasL = true;
    for (let i = 12; i < 54; i++) {
      dst.vec[i] = a.vec[i] * inv + b.vec[i] * alpha;
    }
  } else if (a.hasL && alpha < 0.5) {
    dst.hasL = true;
    dst.vec.set(a.vec.subarray(12, 54), 12);
  } else if (b.hasL && alpha >= 0.5) {
    dst.hasL = true;
    dst.vec.set(b.vec.subarray(12, 54), 12);
  } else {
    dst.hasL = false;
    dst.vec.fill(0, 12, 54);
  }

  if (a.hasR && b.hasR) {
    dst.hasR = true;
    for (let i = 54; i < 96; i++) {
      dst.vec[i] = a.vec[i] * inv + b.vec[i] * alpha;
    }
  } else if (a.hasR && alpha < 0.5) {
    dst.hasR = true;
    dst.vec.set(a.vec.subarray(54, 96), 54);
  } else if (b.hasR && alpha >= 0.5) {
    dst.hasR = true;
    dst.vec.set(b.vec.subarray(54, 96), 54);
  } else {
    dst.hasR = false;
    dst.vec.fill(0, 54, 96);
  }
}

function fillSnapshot(): number {
  if (ringCount < BUFFER_SIZE) {
    for (let i = 0; i < ringCount; i++) {
      snapshotBuffer[i] = ringBuffer[i]!;
    }
    return ringCount;
  }
  for (let i = 0; i < BUFFER_SIZE; i++) {
    snapshotBuffer[i] = ringBuffer[(ringHead + i) % BUFFER_SIZE]!;
  }
  return BUFFER_SIZE;
}

/**
 * Resample live timestamped frames cleanly across [startTime, endTime] into `outSeq`.
 * Adapts to any live camera frame rate without distortion.
 */
function buildResampledWindow(
  snapLen: number,
  durationMs: number,
  endLagMs: number,
  outSeq: CanonicalFrame[]
): boolean {
  const latestT = snapshotBuffer[snapLen - 1].timestamp;
  const oldestT = snapshotBuffer[0].timestamp;
  const endT = latestT - endLagMs;
  const startT = endT - durationMs;

  if (endT - oldestT < durationMs * 0.65) {
    return false;
  }

  const effectiveStart = Math.max(oldestT, startT);
  let cursor = 0;

  for (let i = 0; i < RESAMPLED_LEN; i++) {
    const targetT = effectiveStart + (i / (RESAMPLED_LEN - 1)) * (endT - effectiveStart);

    while (cursor + 1 < snapLen && snapshotBuffer[cursor + 1].timestamp < targetT) {
      cursor++;
    }

    const f0 = snapshotBuffer[cursor];
    const f1 = cursor + 1 < snapLen ? snapshotBuffer[cursor + 1] : f0;
    const dt = f1.timestamp - f0.timestamp;
    const alpha = dt > 0.5 ? Math.max(0, Math.min(1, (targetT - f0.timestamp) / dt)) : 0;
    interpolateCanonical(f0.canonical, f1.canonical, alpha, outSeq[i]);
  }

  return true;
}

function dtwDistance(
  seq1: CanonicalFrame[],
  seq2: CanonicalFrame[],
  maxCost: number = Infinity
): number {
  const n = seq1.length;
  const m = seq2.length;
  const r = SAKOE_CHIBA_RADIUS;

  if (dtwPrevRow.length < m + 1) {
    dtwPrevRow = new Float64Array(m + 1);
    dtwCurrRow = new Float64Array(m + 1);
  }

  dtwPrevRow.fill(Infinity, 0, m + 1);
  dtwPrevRow[0] = 0;

  for (let i = 1; i <= n; i++) {
    dtwCurrRow.fill(Infinity, 0, m + 1);
    const jStart = Math.max(1, Math.floor(((i - 1) * m) / n) + 1 - r);
    const jEnd = Math.min(m, Math.ceil((i * m) / n) + r);
    let minRowCost = Infinity;

    for (let j = jStart; j <= jEnd; j++) {
      const cost = canonicalFrameDistance(seq1[i - 1], seq2[j - 1]);
      const cell = cost + Math.min(dtwPrevRow[j], dtwCurrRow[j - 1], dtwPrevRow[j - 1]);
      dtwCurrRow[j] = cell;
      if (cell < minRowCost) minRowCost = cell;
    }

    if (minRowCost > maxCost) {
      return Infinity;
    }

    const tmp = dtwPrevRow;
    dtwPrevRow = dtwCurrRow;
    dtwCurrRow = tmp;
  }

  return dtwPrevRow[m];
}

function matchGesture() {
  const result = {
    gesture: null as string | null,
    distance: Infinity,
    confidence: 0,
    scores: {} as Record<string, number>,
    bufferFill: ringCount,
  };

  if (ringCount < 10 || Object.keys(templateClasses).length === 0) {
    return result;
  }

  const now = Date.now();
  if (now - lastRecognitionTime < COOLDOWN_MS) {
    return result;
  }

  const snapLen = fillSnapshot();
  const totalSpanMs = snapshotBuffer[snapLen - 1].timestamp - snapshotBuffer[0].timestamp;
  if (totalSpanMs < 550) {
    return result;
  }

  // Build valid resampled windows once for all templates
  const activeWindows: CanonicalFrame[][] = [];
  for (let w = 0; w < WINDOW_SPECS.length; w++) {
    const spec = WINDOW_SPECS[w];
    if (buildResampledWindow(snapLen, spec.durationMs, spec.endLagMs, resampledPool[w])) {
      activeWindows.push(resampledPool[w]);
    }
  }
  if (activeWindows.length === 0) {
    // Fallback if buffer is still filling (< ~700ms): resample whole span to 40
    const whole = resampleSequence(
      snapshotBuffer.slice(0, snapLen).map((f) => f.canonical),
      RESAMPLED_LEN
    );
    activeWindows.push(whole);
  }

  let bestGesture: string | null = null;
  let minDistance = Infinity;
  let secondBestDistance = Infinity;

  for (const [className, templateClass] of Object.entries(templateClasses)) {
    let bestClassDist = Infinity;

    for (const variation of templateClass.variations) {
      const tempSeq = variation.sequence;
      const len = tempSeq.length;

      for (let w = 0; w < activeWindows.length; w++) {
        const maxRawCost = (bestClassDist / 10.0) * Math.max(RESAMPLED_LEN, len);
        const rawDist = dtwDistance(activeWindows[w], tempSeq, maxRawCost);
        if (rawDist === Infinity) continue;

        const normDist = (rawDist / Math.max(RESAMPLED_LEN, len)) * 10.0;
        if (normDist < bestClassDist) {
          bestClassDist = normDist;
        }
      }
    }

    result.scores[className] = Math.round(bestClassDist * 100) / 100;

    if (bestClassDist < minDistance) {
      secondBestDistance = minDistance;
      minDistance = bestClassDist;
      bestGesture = className;
    } else if (bestClassDist < secondBestDistance) {
      secondBestDistance = bestClassDist;
    }
  }

  result.distance = minDistance;

  if (bestGesture !== null && minDistance < threshold) {
    const margin =
      Number.isFinite(secondBestDistance) && minDistance > 0.01
        ? secondBestDistance / minDistance
        : 2.0;

    // Stretched exponential calibration + class-separation margin adjustment
    const scale = threshold * 0.84;
    const baseConf = 100 * Math.exp(-Math.pow(minDistance / scale, 1.5));
    const marginAdj = Math.max(-14, Math.min(10, (margin - 1.2) * 18));
    const calculatedConfidence = Math.max(0, Math.min(100, Math.round(baseConf + marginAdj)));

    const hasAcceptableMargin = !Number.isFinite(secondBestDistance) || margin >= 1.12;
    if (calculatedConfidence >= 58 && hasAcceptableMargin) {
      // Immediate confirmation when very confident and clearly separated; otherwise 2-hit debounce
      const fastTrack = calculatedConfidence >= 86 && margin >= 1.45;
      if (!fastTrack) {
        if (
          pendingCandidate === bestGesture &&
          now - pendingCandidateAt <= DEBOUNCE_WINDOW_MS
        ) {
          pendingCandidateCount++;
        } else {
          pendingCandidate = bestGesture;
          pendingCandidateCount = 1;
        }
        pendingCandidateAt = now;

        if (pendingCandidateCount < 2) {
          return result;
        }
      }

      pendingCandidate = null;
      pendingCandidateCount = 0;
      result.gesture = bestGesture;
      result.confidence = calculatedConfidence;
      lastRecognitionTime = now;
      console.log(
        `[DTW Worker] ✅ RECOGNIZED: "${bestGesture}" dist=${minDistance.toFixed(2)} margin=${margin.toFixed(2)}x conf=${calculatedConfidence}%`
      );
    } else {
      pendingCandidate = null;
      pendingCandidateCount = 0;
    }
  } else {
    pendingCandidate = null;
    pendingCandidateCount = 0;
  }

  return result;
}

async function fetchTemplateBuffer(
  filename: string,
  baseUrl: string,
  preferApi: boolean
): Promise<ArrayBuffer | null> {
  const apiUrls = [
    baseUrl ? `${baseUrl}/api/templates/${filename}` : null,
    `/api/templates/${filename}`,
  ].filter(Boolean) as string[];
  const staticUrls = [
    baseUrl ? `${baseUrl}/templates/${filename}` : null,
    `/templates/${filename}`,
  ].filter(Boolean) as string[];

  const urlsToTry = preferApi ? [...apiUrls, ...staticUrls] : [...staticUrls, ...apiUrls];
  for (const url of urlsToTry) {
    try {
      const attempt = await fetch(url);
      if (attempt.ok) {
        return await attempt.arrayBuffer();
      }
    } catch {
      // Try next URL
    }
  }
  return null;
}

async function loadAllTemplates(apiBase: string): Promise<string[]> {
  let baseUrl = "";
  if (apiBase && apiBase.length > 0) {
    baseUrl = apiBase;
  } else {
    try {
      baseUrl = new URL(".", self.location.href).origin;
    } catch {
      baseUrl = self.location.origin || "";
    }
  }

  // 1. Static bundled manifest
  const staticFiles = new Set<string>();
  for (const cls of STATIC_CLASSES) {
    for (let v = 1; v <= VARIATIONS_PER_CLASS; v++) {
      staticFiles.add(`reference_${cls}_${String(v).padStart(2, "0")}.npy`);
    }
  }

  // 2. Dynamic backend template discovery (picks up newly created gestures & overrides)
  const apiFiles = new Set<string>();
  const listUrls = [
    baseUrl ? `${baseUrl}/api/templates` : null,
    "/api/templates",
  ].filter(Boolean) as string[];

  for (const listUrl of listUrls) {
    try {
      const res = await fetch(listUrl);
      if (res.ok) {
        const contentType = res.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const files = (await res.json()) as unknown;
          if (Array.isArray(files)) {
            for (const f of files) {
              if (typeof f === "string" && f.endsWith(".npy")) {
                apiFiles.add(f);
              }
            }
            break;
          }
        }
      }
    } catch {
      // Express / serverless API absent (e.g. offline APK) — continue cleanly
    }
  }

  // 3. Browser IndexedDB custom gestures (offline APK & immediate client saves)
  const idbMap = new Map<string, ArrayBuffer>();
  const idbRecords = await listCustomTemplates();
  for (const rec of idbRecords) {
    if (rec.filename.endsWith(".npy")) {
      idbMap.set(rec.filename, rec.data);
    }
  }

  const allFilenames = Array.from(new Set([...staticFiles, ...apiFiles, ...idbMap.keys()]));
  const loadedClasses: Record<string, GestureTemplateClass> = {};
  let successCount = 0;
  let failCount = 0;

  const parsedEntries = await Promise.all(
    allFilenames.map(async (filename) => {
      try {
        const buffer =
          idbMap.get(filename) ??
          (await fetchTemplateBuffer(filename, baseUrl, apiFiles.has(filename)));
        if (!buffer) {
          failCount++;
          return null;
        }

        const rawFrames = parseNpy(buffer);
        const canonicalSeq = resampleSequence(
          rawFrames.map((fr) => canonicalize106Frame(fr, LEGACY_ASPECT_RATIO)),
          RESAMPLED_LEN
        );
        successCount++;
        return {
          className: parseClassName(filename),
          variation: { filename, sequence: canonicalSeq },
        };
      } catch (err) {
        console.warn(`[DTW Worker] Failed loading template ${filename}:`, err);
        failCount++;
        return null;
      }
    })
  );

  for (const entry of parsedEntries) {
    if (!entry) continue;
    if (!loadedClasses[entry.className]) {
      loadedClasses[entry.className] = { name: entry.className, variations: [] };
    }
    loadedClasses[entry.className].variations.push(entry.variation);
  }

  templateClasses = loadedClasses;
  const classNames = Object.keys(templateClasses).sort();
  console.log(
    `[DTW Worker] Loaded ${classNames.length} classes (${successCount} templates, ${idbMap.size} IndexedDB, ${apiFiles.size} API, ${failCount} missing)`
  );
  return classNames;
}

// ─── Worker Message Handler ──────────────────────────────────────────
self.onmessage = async (e: MessageEvent) => {
  const { type, payload, id } = e.data;

  try {
    if (type === "LOAD_TEMPLATES") {
      const names = await loadAllTemplates(payload?.apiBase ?? "");
      self.postMessage({ id, type: "LOAD_TEMPLATES_DONE", payload: names });
    } else if (type === "PUSH_FRAME") {
      const vec: Float32Array = payload instanceof Float32Array ? payload : payload.vec;
      const timestamp: number =
        payload instanceof Float32Array ? performance.now() : payload.timestamp;

      ringBuffer[ringHead] = {
        canonical: canonicalize106Frame(vec, LEGACY_ASPECT_RATIO),
        timestamp,
      };
      ringHead = (ringHead + 1) % BUFFER_SIZE;
      if (ringCount < BUFFER_SIZE) ringCount++;
      self.postMessage({ id, type: "PUSH_FRAME_DONE", payload: ringCount });
    } else if (type === "MATCH_GESTURE") {
      const result = matchGesture();
      self.postMessage({ id, type: "MATCH_GESTURE_DONE", payload: result });
    } else if (type === "CLEAR_BUFFER") {
      ringHead = 0;
      ringCount = 0;
      pendingCandidate = null;
      pendingCandidateCount = 0;
      self.postMessage({ id, type: "CLEAR_BUFFER_DONE" });
    } else if (type === "SET_THRESHOLD") {
      threshold = payload;
      self.postMessage({ id, type: "SET_THRESHOLD_DONE" });
    }
  } catch (err: any) {
    self.postMessage({ id, type: "ERROR", payload: err.message });
  }
};
