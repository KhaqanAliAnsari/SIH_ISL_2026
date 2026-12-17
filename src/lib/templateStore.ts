/**
 * templateStore.ts
 *
 * IndexedDB storage for custom gesture `.npy` templates recorded in the browser.
 * Accessible from both Window (TemplateRecorderModal) and Web Worker (dtwWorker)
 * so custom signs persist across reloads on Express, static web, and offline APK builds.
 */

const DB_NAME = "signkyc_custom_templates_v1";
const STORE_NAME = "templates";
const DB_VERSION = 1;

export interface StoredTemplateRecord {
  filename: string;
  data: ArrayBuffer;
  updatedAt: number;
}

function openTemplateDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "filename" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open template DB"));
  });
}

export async function saveCustomTemplate(filename: string, bytes: Uint8Array): Promise<void> {
  const db = await openTemplateDb();
  const bufferCopy = bytes.slice().buffer;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put({
      filename,
      data: bufferCopy,
      updatedAt: Date.now(),
    } satisfies StoredTemplateRecord);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to save custom template"));
    };
  });
}

export async function listCustomTemplates(): Promise<StoredTemplateRecord[]> {
  try {
    const db = await openTemplateDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredTemplateRecord[]) ?? []);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error("Failed to list custom templates"));
      };
    });
  } catch {
    return [];
  }
}
