/**
 * dtwWorker.ts
 *
 * Dedicated Web Worker for Dynamic Time Warping gesture classification over
 * rotation-, scale-, and 16:9-aspect-normalized hand + arm kinematic descriptors.
 */

import {
  ARMS_DIM,
  FEATURE_DIM,
  HAND_COORD_DIM,
  HAND_SHAPE_DIM,
  INTER_DIM,
  TEMPLATE_ASPECT_RATIO,
  canonicalFrameDistance,
  canonicalize106Frame,
  type CanonicalFrame,
} from "./gestureFeatures";
import { listCustomTemplates } from "./templateStore";

const BUFFER_SIZE = 120;
const RESAMPLED_LEN = 40;
const DEFAULT_THRESHOLD = 5.5;
const SAKOE_CHIBA_RADIUS = 5;
const COOLDOWN_MS = 1000;
const DEBOUNCE_WINDOW_MS = 1000;
const STALE_GAP_MS = 1800;
const NO_HAND_STALE_MS = 1400;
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
let lastRecognitionTime = -Infinity;
let lastActiveHandTime = 0;
let lastFrameTime = 0;
let pendingCandidate: string | null = null;
let pendingCandidateCount = 0;
let pendingCandidateAt = -Infinity;
let lastDiagnosticLogTime = -Infinity;

// ─── Timestamped Ring Buffer ─────────────────────────────────────────
const ringBuffer: Array<BufferedFrame | undefined> = new Array(BUFFER_SIZE);
let ringHead = 0;
let ringCount = 0;

const snapshotBuffer: BufferedFrame[] = new Array(BUFFER_SIZE);

// ─── Pre-allocated DTW Cost Matrix ───────────────────────────────────
const MAX_SEQ_LEN = RESAMPLED_LEN + 1;
let dtwPrevRow = new Float64Array(MAX_SEQ_LEN + 1);
let dtwCurrRow = new Float64Array(MAX_SEQ_LEN + 1);

// Covers brief 0.55s digits through 1.6s multi-part dynamic signs
const WINDOW_SPECS: Array<{ durationMs: number; endLagMs: number }> = [
  { durationMs: 650, endLagMs: 0 },
  { durationMs: 950, endLagMs: 0 },
  { durationMs: 1300, endLagMs: 0 },
  { durationMs: 1600, endLagMs: 0 },
  { durationMs: 950, endLagMs: 180 },
  { durationMs: 1300, endLagMs: 180 },
];

function createEmptyCanonical(): CanonicalFrame {
  return {
    arms: new Float32Array(ARMS_DIM),
    inter: new Float32Array(INTER_DIM),
    lhCoords: new Float32Array(HAND_COORD_DIM),
    lhShape: new Float32Array(HAND_SHAPE_DIM),
    rhCoords: new Float32Array(HAND_COORD_DIM),
    rhShape: new Float32Array(HAND_SHAPE_DIM),
    hasL: false,
    hasR: false,
    lResting: false,
    rResting: false,
  };
}

const resampledPool: CanonicalFrame[][] = WINDOW_SPECS.map(() =>
  Array.from({ length: RESAMPLED_LEN }, () => createEmptyCanonical())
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

function interpolateArray(
  a: Float32Array,
  b: Float32Array,
  alpha: number,
  dst: Float32Array
): void {
  const inv = 1 - alpha;
  for (let i = 0; i < a.length; i++) {
    dst[i] = a[i] * inv + b[i] * alpha;
  }
}

function interpolateCanonical(
  a: CanonicalFrame,
  b: CanonicalFrame,
  alpha: number,
  dst: CanonicalFrame
): void {
  interpolateArray(a.arms, b.arms, alpha, dst.arms);
  interpolateArray(a.inter, b.inter, alpha, dst.inter);

  if (a.hasL && b.hasL) {
    dst.hasL = true;
    interpolateArray(a.lhCoords, b.lhCoords, alpha, dst.lhCoords);
    interpolateArray(a.lhShape, b.lhShape, alpha, dst.lhShape);
  } else if (a.hasL && alpha < 0.5) {
    dst.hasL = true;
    dst.lhCoords.set(a.lhCoords);
    dst.lhShape.set(a.lhShape);
  } else if (b.hasL && alpha >= 0.5) {
    dst.hasL = true;
    dst.lhCoords.set(b.lhCoords);
    dst.lhShape.set(b.lhShape);
  } else {
    dst.hasL = false;
    dst.lhCoords.fill(0);
    dst.lhShape.fill(0);
  }

  if (a.hasR && b.hasR) {
    dst.hasR = true;
    interpolateArray(a.rhCoords, b.rhCoords, alpha, dst.rhCoords);
    interpolateArray(a.rhShape, b.rhShape, alpha, dst.rhShape);
  } else if (a.hasR && alpha < 0.5) {
    dst.hasR = true;
    dst.rhCoords.set(a.rhCoords);
    dst.rhShape.set(a.rhShape);
  } else if (b.hasR && alpha >= 0.5) {
    dst.hasR = true;
    dst.rhCoords.set(b.rhCoords);
    dst.rhShape.set(b.rhShape);
  } else {
    dst.hasR = false;
    dst.rhCoords.fill(0);
    dst.rhShape.fill(0);
  }

  dst.lResting = alpha < 0.5 ? a.lResting : b.lResting;
  dst.rResting = alpha < 0.5 ? a.rResting : b.rResting;
}

function resampleSequence(
  frames: CanonicalFrame[],
  targetLen: number
): CanonicalFrame[] {
  if (frames.length === targetLen) return frames;
  if (frames.length === 0) return [];
  const out: CanonicalFrame[] = new Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const pos = (i / (targetLen - 1)) * (frames.length - 1);
    const idx0 = Math.floor(pos);
    const idx1 = Math.min(frames.length - 1, idx0 + 1);
    const alpha = pos - idx0;
    const dst = createEmptyCanonical();
    interpolateCanonical(frames[idx0], frames[idx1], alpha, dst);
    out[i] = dst;
  }
  return out;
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
 * Resample an active-hand-trimmed window `[startT .. endT]` onto `RESAMPLED_LEN` frames.
 * Trimming leading/trailing frames without detected hands stops idle gaps from diluting brief signs.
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

  if (endT - oldestT < durationMs * 0.6) {
    return false;
  }

  let firstIdx = -1;
  let lastIdx = -1;
  let activeHands = 0;
  let totalInWin = 0;

  for (let i = 0; i < snapLen; i++) {
    const t = snapshotBuffer[i].timestamp;
    if (t < startT || t > endT) continue;
    totalInWin++;
    const c = snapshotBuffer[i].canonical;
    if (c.hasL || c.hasR) {
      activeHands++;
      if (firstIdx < 0) firstIdx = i;
      lastIdx = i;
    }
  }

  if (firstIdx < 0 || lastIdx <= firstIdx || totalInWin < 6) {
    return false;
  }
  if (activeHands < 5 || activeHands / (lastIdx - firstIdx + 1) < 0.45) {
    return false;
  }

  const trimStartT = snapshotBuffer[firstIdx].timestamp;
  const trimEndT = snapshotBuffer[lastIdx].timestamp;
  if (trimEndT - trimStartT < 250) {
    return false;
  }

  let cursor = firstIdx;
  for (let i = 0; i < RESAMPLED_LEN; i++) {
    const targetT = trimStartT + (i / (RESAMPLED_LEN - 1)) * (trimEndT - trimStartT);
    while (cursor + 1 <= lastIdx && snapshotBuffer[cursor + 1].timestamp < targetT) {
      cursor++;
    }
    const f0 = snapshotBuffer[cursor];
    const f1 = cursor + 1 <= lastIdx ? snapshotBuffer[cursor + 1] : f0;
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

function scoreConfidence(dist: number, margin: number): number {
  if (dist >= threshold) return 0;
  const base = 100 * (1 - 0.46 * Math.pow(dist / threshold, 1.35));
  const marginAdj = Math.max(-10, Math.min(8, (margin - 1.2) * 16));
  return Math.max(0, Math.min(100, Math.round(base + marginAdj)));
}

function resetBufferState(): void {
  ringHead = 0;
  ringCount = 0;
  pendingCandidate = null;
  pendingCandidateCount = 0;
}

function matchGesture() {
  const result = {
    gesture: null as string | null,
    distance: Infinity,
    confidence: 0,
    scores: {} as Record<string, number>,
    bufferFill: ringCount,
  };

  if (ringCount < 8 || Object.keys(templateClasses).length === 0) {
    return result;
  }

  const now = performance.now();
  if (now - lastRecognitionTime < COOLDOWN_MS) {
    return result;
  }

  const snapLen = fillSnapshot();
  const totalSpanMs = snapshotBuffer[snapLen - 1].timestamp - snapshotBuffer[0].timestamp;
  if (totalSpanMs < 350) {
    return result;
  }

  const activeWindows: CanonicalFrame[][] = [];
  for (let w = 0; w < WINDOW_SPECS.length; w++) {
    const spec = WINDOW_SPECS[w];
    if (buildResampledWindow(snapLen, spec.durationMs, spec.endLagMs, resampledPool[w])) {
      activeWindows.push(resampledPool[w]);
    }
  }

  if (activeWindows.length === 0) {
    // Allow matching early active buffers (<650ms) when hands are clearly visible
    const activeFrames: CanonicalFrame[] = [];
    for (let i = 0; i < snapLen; i++) {
      const c = snapshotBuffer[i].canonical;
      if (c.hasL || c.hasR) activeFrames.push(c);
    }
    if (activeFrames.length < 8) {
      return result;
    }
    activeWindows.push(resampleSequence(activeFrames, RESAMPLED_LEN));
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

  if (bestGesture !== null) {
    const margin =
      Number.isFinite(secondBestDistance) && minDistance > 0.01
        ? secondBestDistance / minDistance
        : 2.0;
    const calculatedConfidence = scoreConfidence(minDistance, margin);
    const hasAcceptableMargin = !Number.isFinite(secondBestDistance) || margin >= 1.12;

    if (minDistance < threshold && calculatedConfidence >= 55 && hasAcceptableMargin) {
      const fastTrack = calculatedConfidence >= 82 && margin >= 1.35;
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
      return result;
    }

    pendingCandidate = null;
    pendingCandidateCount = 0;
    if (now - lastDiagnosticLogTime >= 2500) {
      lastDiagnosticLogTime = now;
      console.log(
        `[DTW Worker] Top candidate "${bestGesture}" dist=${minDistance.toFixed(2)} (thresh=${threshold}) margin=${margin.toFixed(2)}x conf=${calculatedConfidence}%`
      );
    }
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
      if (!attempt.ok) continue;
      const contentType = (attempt.headers.get("content-type") || "").toLowerCase();
      if (contentType.includes("text/html")) continue;

      const buf = await attempt.arrayBuffer();
      if (buf.byteLength < 12) continue;
      const view = new DataView(buf);
      const magic = String.fromCharCode(
        view.getUint8(0), view.getUint8(1), view.getUint8(2),
        view.getUint8(3), view.getUint8(4), view.getUint8(5)
      );
      if (magic === "\x93NUMPY") {
        return buf;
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

  const staticFiles = new Set<string>();
  for (const cls of STATIC_CLASSES) {
    for (let v = 1; v <= VARIATIONS_PER_CLASS; v++) {
      staticFiles.add(`reference_${cls}_${String(v).padStart(2, "0")}.npy`);
    }
  }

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
      // Express / serverless API unavailable (offline APK / static hosting)
    }
  }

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
          rawFrames.map((fr) => canonicalize106Frame(fr, TEMPLATE_ASPECT_RATIO)),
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

      if (lastFrameTime > 0 && timestamp - lastFrameTime > STALE_GAP_MS) {
        resetBufferState();
      }
      lastFrameTime = timestamp;

      const canonical = canonicalize106Frame(vec, TEMPLATE_ASPECT_RATIO);
      if (canonical.hasL || canonical.hasR) {
        lastActiveHandTime = timestamp;
      } else if (lastActiveHandTime > 0 && timestamp - lastActiveHandTime > NO_HAND_STALE_MS) {
        resetBufferState();
      }

      ringBuffer[ringHead] = { canonical, timestamp };
      ringHead = (ringHead + 1) % BUFFER_SIZE;
      if (ringCount < BUFFER_SIZE) ringCount++;
      self.postMessage({ id, type: "PUSH_FRAME_DONE", payload: ringCount });
    } else if (type === "MATCH_GESTURE") {
      const result = matchGesture();
      self.postMessage({ id, type: "MATCH_GESTURE_DONE", payload: result });
    } else if (type === "CLEAR_BUFFER") {
      resetBufferState();
      self.postMessage({ id, type: "CLEAR_BUFFER_DONE" });
    } else if (type === "SET_THRESHOLD") {
      threshold = payload;
      self.postMessage({ id, type: "SET_THRESHOLD_DONE" });
    }
  } catch (err: any) {
    self.postMessage({ id, type: "ERROR", payload: err.message });
  }
};
