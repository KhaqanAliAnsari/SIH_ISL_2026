/**
 * visionEngine.ts
 *
 * StrictMode-safe async proxy for the dedicated Vision Web Worker.
 * Uses an epoch counter and single shared init promise so rapid mount/unmount
 * cycles in React StrictMode never hit a 10s init timeout or orphan workers.
 */

import VisionWorker from "./visionWorker?worker";
import {
  getWasmUrl,
  getModelUrl,
  POSE_MODEL_FILENAME,
  HAND_MODEL_FILENAME,
  TEMPLATE_ASPECT_RATIO,
  type HolisticResult,
} from "./holisticLandmarker";

export interface VisionResult {
  result: HolisticResult;
  featureVec: Float32Array;
}

const INIT_TIMEOUT_MS = 20000;

let worker: Worker | null = null;
let messageIdCounter = 0;
const pendingPromises: Record<number, { resolve: (val: any) => void; reject: (err: any) => void }> = {};
let initPromise: Promise<{ delegate: string }> | null = null;
let activeDelegate = "GPU";
let isReady = false;
let workerEpoch = 0;

function rejectAllPending(err: Error): void {
  for (const id in pendingPromises) {
    pendingPromises[id].reject(err);
    delete pendingPromises[id];
  }
}

function ensureWorker(): Worker {
  if (!worker) {
    worker = new VisionWorker();
    worker.onmessage = (e: MessageEvent) => {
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
    worker.onerror = (err) => {
      console.error("[VisionEngine] Worker uncaught error:", err);
      rejectAllPending(new Error(err.message || "Vision worker crashed"));
      isReady = false;
      initPromise = null;
    };
  }
  return worker;
}

function postToWorker<T>(type: string, payload?: any, transferList?: Transferable[]): Promise<T> {
  const w = ensureWorker();
  return new Promise((resolve, reject) => {
    const id = messageIdCounter++;
    pendingPromises[id] = { resolve, reject };
    if (transferList && transferList.length > 0) {
      w.postMessage({ id, type, payload }, transferList);
    } else {
      w.postMessage({ id, type, payload });
    }
  });
}

/**
 * Initialize the Vision Worker with MediaPipe WASM and model files.
 */
export async function initVisionWorker(): Promise<{ delegate: string }> {
  if (isReady && worker) return { delegate: activeDelegate };
  if (initPromise) return initPromise;

  const epoch = workerEpoch;
  initPromise = (async () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    let wasmUrl = getWasmUrl();
    let poseModelUrl = getModelUrl(POSE_MODEL_FILENAME);
    let handModelUrl = getModelUrl(HAND_MODEL_FILENAME);

    if (origin && wasmUrl.startsWith("/")) wasmUrl = `${origin}${wasmUrl}`;
    if (origin && poseModelUrl.startsWith("/")) poseModelUrl = `${origin}${poseModelUrl}`;
    if (origin && handModelUrl.startsWith("/")) handModelUrl = `${origin}${handModelUrl}`;

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const res = await Promise.race([
        postToWorker<{ delegate: string }>("INIT", {
          wasmUrl,
          poseModelUrl,
          handModelUrl,
        }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error("Vision worker init timed out")),
            INIT_TIMEOUT_MS
          );
        }),
      ]);

      if (epoch !== workerEpoch) {
        throw new Error("Vision worker closed during initialization");
      }

      isReady = true;
      activeDelegate = res.delegate;
      return res;
    } catch (err) {
      if (epoch === workerEpoch) {
        initPromise = null;
      }
      throw err;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  })();

  return initPromise;
}

/**
 * Detect pose and hands from a transferred ImageBitmap (zero-copy).
 */
export function detectFrame(
  bitmap: ImageBitmap,
  timestamp: number,
  aspectRatio: number = TEMPLATE_ASPECT_RATIO
): Promise<VisionResult> {
  if (!isReady && !initPromise) {
    bitmap.close();
    return Promise.reject(new Error("Vision worker is not initialized"));
  }

  return postToWorker<VisionResult>(
    "DETECT_FRAME",
    { bitmap, timestamp, aspectRatio },
    [bitmap]
  );
}

/**
 * Clean up the worker and terminate its background thread immediately.
 */
export async function closeVisionWorker(): Promise<void> {
  workerEpoch++;
  isReady = false;
  initPromise = null;

  if (worker) {
    try {
      worker.postMessage({ id: -1, type: "CLOSE" });
    } catch {
      // Ignore post errors on closing worker
    }
    worker.terminate();
    worker = null;
  }
  rejectAllPending(new Error("Vision worker closed"));
}
