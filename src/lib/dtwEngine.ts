/**
 * dtwEngine.ts
 *
 * Async Proxy for the Dedicated DTW Web Worker.
 * Passes timestamped feature frames and coordinates dynamic template reloading.
 */

import DtwWorker from "./dtwWorker?worker";
import { FEATURE_DIM } from "./gestureFeatures";

export const STOP_GESTURE_NAME = "stop";
export const BUFFER_SIZE = 120;
export { FEATURE_DIM };

export interface MatchResult {
  gesture: string | null;
  distance: number;
  confidence: number;
  scores: Record<string, number>;
  bufferFill: number;
}

let worker: Worker | null = null;
let messageIdCounter = 0;
const pendingPromises: Record<number, { resolve: (val: any) => void; reject: (err: any) => void }> = {};

function initWorker() {
  if (!worker) {
    worker = new DtwWorker();
    worker.onmessage = (e) => {
      const { id, type, payload } = e.data;
      if (pendingPromises[id]) {
        if (type === "ERROR") {
          pendingPromises[id].reject(new Error(payload));
        } else {
          pendingPromises[id].resolve(payload);
        }
        delete pendingPromises[id];
      }
    };
  }
}

function postToWorker<T>(type: string, payload?: any): Promise<T> {
  initWorker();
  return new Promise((resolve, reject) => {
    const id = messageIdCounter++;
    pendingPromises[id] = { resolve, reject };
    worker!.postMessage({ id, type, payload });
  });
}

// ─── Proxy APIs ────────────────────────────────────────────────────────
let cachedTemplateNames: string[] = [];
let cachedBufferFill = 0;

export async function loadTemplates(apiBase = ""): Promise<string[]> {
  const effectiveBase = apiBase || (typeof window !== "undefined" ? window.location.origin : "");
  const names = await postToWorker<string[]>("LOAD_TEMPLATES", { apiBase: effectiveBase });
  cachedTemplateNames = names;
  return names;
}

export function getTemplateCount(): number {
  return cachedTemplateNames.length;
}

export function getTemplateNames(): string[] {
  return cachedTemplateNames;
}

export function getBufferFill(): number {
  return cachedBufferFill;
}

export async function pushFrame(
  featureVector: Float32Array,
  timestamp: number = typeof performance !== "undefined" ? performance.now() : Date.now()
): Promise<number> {
  if (cachedBufferFill < 120) cachedBufferFill++;

  const fill = await postToWorker<number>("PUSH_FRAME", { vec: featureVector, timestamp });
  cachedBufferFill = fill;
  return fill;
}

export async function clearBuffer(): Promise<void> {
  cachedBufferFill = 0;
  return postToWorker<void>("CLEAR_BUFFER");
}

export async function setThreshold(t: number): Promise<void> {
  return postToWorker<void>("SET_THRESHOLD", t);
}

export async function matchGesture(): Promise<MatchResult> {
  const match = await postToWorker<MatchResult>("MATCH_GESTURE");
  if (match.gesture) {
    cachedBufferFill = 0;
  }
  return match;
}

export function isStopGesture(name: string): boolean {
  return name.toLowerCase() === STOP_GESTURE_NAME;
}

// ─── Encoding ────────────────────────────────────────────────────────

export function encodeNpy(frames: Float32Array[]): Uint8Array {
  const numFrames = frames.length;
  const dictStr = `{'descr': '<f4', 'fortran_order': False, 'shape': (${numFrames}, ${FEATURE_DIM}), }`;

  let pad = 64 - ((10 + dictStr.length + 1) % 64);
  if (pad === 64) pad = 0;

  const headerStr = dictStr + " ".repeat(pad) + "\n";
  const headerLen = headerStr.length;

  const buffer = new ArrayBuffer(10 + headerLen + numFrames * FEATURE_DIM * 4);
  const view = new DataView(buffer);
  const uint8 = new Uint8Array(buffer);

  uint8.set([0x93, 78, 85, 77, 80, 89], 0);
  uint8.set([1, 0], 6);
  view.setUint16(8, headerLen, true);

  for (let i = 0; i < headerLen; i++) {
    uint8[10 + i] = headerStr.charCodeAt(i);
  }

  const floatArray = new Float32Array(buffer, 10 + headerLen);
  let offset = 0;
  for (const frame of frames) {
    floatArray.set(frame, offset);
    offset += FEATURE_DIM;
  }

  return uint8;
}
