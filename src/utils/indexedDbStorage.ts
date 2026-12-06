/**
 * indexedDbStorage.ts
 * High-performance, asynchronous IndexedDB storage layer with seamless LocalStorage fallback.
 * Solves the synchronous UI-blocking latency and the 5MB quota limit for 8h-12h daily workloads.
 */

import { DocumentSnapshot } from '../types';

const DB_NAME = 'WordPad_Storage_DB';
const DB_VERSION = 2;
const STORE_DOCUMENTS = 'documents';
const STORE_SNAPSHOTS = 'snapshots';
const STORE_KV = 'kv_cache';

const STORAGE_KEY_CONTENT = 'wordpad_document_content';
const STORAGE_KEY_SETTINGS = 'wordpad_document_settings';
const LEGACY_STORAGE_KEY_SNAPSHOTS = 'word_doc_snapshots';
export const SNAPSHOTS_UPDATED_EVENT = 'word-snapshots-updated';

let dbInstance: IDBDatabase | null = null;
let isIndexedDbSupported: boolean | null = null;

/**
 * Check whether IndexedDB is available and functioning in the current browser environment.
 */
export function checkIndexedDbSupport(): boolean {
  if (isIndexedDbSupported !== null) return isIndexedDbSupported;
  try {
    if (typeof window === 'undefined' || !window.indexedDB) {
      isIndexedDbSupported = false;
      return false;
    }
    isIndexedDbSupported = true;
    return true;
  } catch {
    isIndexedDbSupported = false;
    return false;
  }
}

/**
 * Open or retrieve the existing IndexedDB connection with schema initialization.
 */
export function getDbConnection(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      return resolve(dbInstance);
    }

    if (!checkIndexedDbSupport()) {
      return reject(new Error('IndexedDB is not supported on this device/environment'));
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_DOCUMENTS)) {
          db.createObjectStore(STORE_DOCUMENTS);
        }
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          const snapshotStore = db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'id' });
          snapshotStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };

      request.onsuccess = (event) => {
        dbInstance = (event.target as IDBOpenDBRequest).result;
        dbInstance.onversionchange = () => {
          dbInstance?.close();
          dbInstance = null;
        };
        resolve(dbInstance);
      };

      request.onerror = (event) => {
        const err = (event.target as IDBOpenDBRequest).error;
        console.warn('IndexedDB open error, will fallback to localStorage:', err);
        isIndexedDbSupported = false;
        reject(err || new Error('Failed to open IndexedDB'));
      };

      request.onblocked = () => {
        console.warn('IndexedDB open blocked by other tabs.');
      };
    } catch (e) {
      isIndexedDbSupported = false;
      reject(e);
    }
  });
}

const STORAGE_KEY_IDB_TS = 'wordpad_idb_content_ts';
const STORAGE_KEY_LOCAL_TS = 'wordpad_local_content_ts';

function readTimestamp(key: string): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const raw = localStorage.getItem(key);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) ? num : 0;
  } catch {
    return 0;
  }
}

function writeTimestamp(key: string, ts: number): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, String(ts));
    }
  } catch {
    // ignore
  }
}

export function syncLocalContentTimestamp(ts: number = Date.now()): void {
  writeTimestamp(STORAGE_KEY_LOCAL_TS, ts);
}

/**
 * Synchronously persist a content snapshot to localStorage and mark its timestamp
 * so startup prioritizes it over older IndexedDB state.
 */
export function saveLocalContentSnapshot(html: string): boolean {
  if (typeof html !== 'string') return false;
  try {
    if (typeof localStorage !== 'undefined') {
      if (html.length <= 2 * 1024 * 1024) {
        localStorage.setItem(STORAGE_KEY_CONTENT, html);
      }
      writeTimestamp(STORAGE_KEY_LOCAL_TS, Date.now());
      return true;
    }
  } catch {
    // ignore quota errors during unload
  }
  return false;
}

/**
 * Save Document Content asynchronously.
 * Saves to IndexedDB without blocking the UI thread, with transparent fallback.
 */
export async function asyncSaveDocumentContent(html: string): Promise<boolean> {
  if (typeof html !== 'string') return false;

  const saveTs = Date.now();
  try {
    const db = await getDbConnection();
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      const store = tx.objectStore(STORE_DOCUMENTS);
      const req = store.put(html, 'current_content');

      req.onsuccess = () => {
        writeTimestamp(STORAGE_KEY_IDB_TS, saveTs);
        resolve(true);
      };
      req.onerror = () => {
        console.warn('IndexedDB put content error, trying fallback');
        try {
          fallbackSaveToLocalStorage(STORAGE_KEY_CONTENT, html);
          writeTimestamp(STORAGE_KEY_LOCAL_TS, saveTs);
          resolve(true);
        } catch (err) {
          reject(err);
        }
      };
    });
  } catch {
    // Graceful fallback to localStorage
    const ok = fallbackSaveToLocalStorage(STORAGE_KEY_CONTENT, html);
    if (ok) writeTimestamp(STORAGE_KEY_LOCAL_TS, saveTs);
    return ok;
  }
}

/**
 * Load Document Content asynchronously from IndexedDB or LocalStorage,
 * automatically picking whichever copy has the newer timestamp.
 */
export async function asyncLoadDocumentContent(): Promise<string | null> {
  const localTs = readTimestamp(STORAGE_KEY_LOCAL_TS);
  const idbTs = readTimestamp(STORAGE_KEY_IDB_TS);

  let localSaved: string | null = null;
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY_CONTENT);
      if (saved && saved.trim()) localSaved = saved;
    }
  } catch {}

  // If a synchronous unload snapshot or fallback is newer than IndexedDB, prefer it
  if (localSaved && localTs > idbTs) {
    void asyncSaveDocumentContent(localSaved).catch(() => {});
    return localSaved;
  }

  try {
    const db = await getDbConnection();
    const content = await new Promise<string | null>((resolve) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readonly');
      const store = tx.objectStore(STORE_DOCUMENTS);
      const req = store.get('current_content');

      req.onsuccess = () => {
        if (typeof req.result === 'string' && req.result.trim()) {
          resolve(req.result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });

    if (content) return content;
  } catch {
    // Ignore and fallback to localStorage
  }

  return localSaved;
}

/**
 * Save Document Settings asynchronously.
 */
export async function asyncSaveDocumentSettings(settings: any): Promise<boolean> {
  if (!settings) return true;

  try {
    const db = await getDbConnection();
    await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      const store = tx.objectStore(STORE_DOCUMENTS);
      const req = store.put(settings, 'current_settings');
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch {}

  // Also mirror settings to localStorage because settings is tiny (< 2KB)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
    }
  } catch {}

  return true;
}

/**
 * Load Document Settings asynchronously.
 */
export async function asyncLoadDocumentSettings(): Promise<any | null> {
  try {
    const db = await getDbConnection();
    const settings = await new Promise<any | null>((resolve) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readonly');
      const store = tx.objectStore(STORE_DOCUMENTS);
      const req = store.get('current_settings');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (settings) return settings;
  } catch {}

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      }
    }
  } catch {}

  return null;
}

function emitSnapshotsUpdated(): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SNAPSHOTS_UPDATED_EVENT));
    }
  } catch {
    // ignore
  }
}

/**
 * Save a Version History Snapshot into IndexedDB (strictly capped at maxLimit = 6).
 * Removes legacy localStorage word_doc_snapshots key.
 */
export async function asyncSaveSnapshot(snapshot: DocumentSnapshot, maxLimit: number = 6): Promise<boolean> {
  if (!snapshot || !snapshot.id) return false;

  try {
    const db = await getDbConnection();
    await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.put(snapshot);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(LEGACY_STORAGE_KEY_SNAPSHOTS);
      } catch {
        // ignore
      }
    }

    // Auto-prune older snapshots if exceeding maxLimit (6)
    const all = await asyncGetAllSnapshots();
    if (all.length > maxLimit) {
      const excess = all.slice(maxLimit);
      for (const old of excess) {
        await asyncDeleteSnapshot(old.id, false);
      }
    }
    emitSnapshotsUpdated();
    return true;
  } catch {
    return false;
  }
}

/**
 * Load all Snapshots from IndexedDB (one-time migration from legacy localStorage word_doc_snapshots if present).
 */
export async function asyncGetAllSnapshots(): Promise<DocumentSnapshot[]> {
  try {
    const db = await getDbConnection();

    // One-time migration if legacy localStorage snapshots exist
    if (typeof localStorage !== 'undefined') {
      try {
        const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY_SNAPSHOTS);
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const txMigrate = db.transaction(STORE_SNAPSHOTS, 'readwrite');
            const migrateStore = txMigrate.objectStore(STORE_SNAPSHOTS);
            parsed.slice(0, 6).forEach((item) => {
              if (item && typeof item === 'object' && item.id) {
                migrateStore.put(item);
              }
            });
          }
          localStorage.removeItem(LEGACY_STORAGE_KEY_SNAPSHOTS);
        }
      } catch {
        try {
          localStorage.removeItem(LEGACY_STORAGE_KEY_SNAPSHOTS);
        } catch {
          // ignore
        }
      }
    }

    const idbSnapshots = await new Promise<DocumentSnapshot[]>((resolve) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as DocumentSnapshot[]) : [];
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });

    return idbSnapshots.sort((a, b) => (b.id > a.id ? 1 : -1)).slice(0, 6);
  } catch {
    return [];
  }
}

/**
 * Delete a Snapshot by ID from IndexedDB.
 */
export async function asyncDeleteSnapshot(id: string, notify: boolean = true): Promise<boolean> {
  try {
    const db = await getDbConnection();
    await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch {}

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_STORAGE_KEY_SNAPSHOTS);
    }
  } catch {}

  if (notify) emitSnapshotsUpdated();
  return true;
}

/**
 * Generic IndexedDB Key-Value Cache helpers for heavy payloads
 * (base64 image library, screen captures, JSON backup & Markdown inspection caches).
 */
export async function asyncPutCache<T>(key: string, value: T): Promise<boolean> {
  if (!key) return false;
  try {
    const db = await getDbConnection();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      const req = store.put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function asyncGetCache<T>(key: string): Promise<T | null> {
  if (!key) return null;
  try {
    const db = await getDbConnection();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const store = tx.objectStore(STORE_KV);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result !== undefined ? (req.result as T) : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function asyncDeleteCache(key: string): Promise<boolean> {
  if (!key) return false;
  try {
    const db = await getDbConnection();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const store = tx.objectStore(STORE_KV);
      const req = store.delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

/**
 * Emergency Cache Cleaner.
 * Instantly purges heavy caches, old snapshots, and orphaned temporary data
 * to guarantee storage availability and unblock the user immediately.
 */
export async function clearStorageCache(): Promise<{ success: boolean; message: string }> {
  let freedItems = 0;

  // 1. Clear LocalStorage non-essential keys
  try {
    if (typeof localStorage !== 'undefined') {
      const keysToClear = [
        'word_doc_cached_snapshot',
        'wordpad_screen_snapshot_temp',
        'word_image_wizard_temp',
        'word_doc_snapshots',
        'wordpad_image_library',
      ];
      keysToClear.forEach((k) => {
        if (localStorage.getItem(k) !== null) {
          localStorage.removeItem(k);
          freedItems++;
        }
      });
    }
  } catch (e) {
    console.warn('LocalStorage cache clear error:', e);
  }

  // 2. Clear SessionStorage
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.clear();
      freedItems++;
    }
  } catch {}

  // 3. Clear heavy KV caches & prune old snapshots in IndexedDB (retain only 3 most recent)
  try {
    const db = await getDbConnection();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_KV, 'readwrite');
        const req = tx.objectStore(STORE_KV).clear();
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
      });
      freedItems++;
    } catch {}

    const snapshots = await asyncGetAllSnapshots();
    if (snapshots.length > 3) {
      const toRemove = snapshots.slice(3);
      for (const s of toRemove) {
        await asyncDeleteSnapshot(s.id, false);
        freedItems++;
      }
      emitSnapshotsUpdated();
    }
  } catch {}

  return {
    success: true,
    message: `Cache cleared successfully (${freedItems} temporary items removed). Storage ready!`,
  };
}

/**
 * Clear active cached document content from both localStorage and IndexedDB
 * without touching user spell-check dictionaries or user-owned local API keys.
 */
export async function clearDocumentContentCache(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY_CONTENT);
      localStorage.removeItem(STORAGE_KEY_LOCAL_TS);
      localStorage.removeItem(STORAGE_KEY_IDB_TS);
    }
  } catch {
    // ignore
  }

  try {
    const db = await getDbConnection();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      const req = tx.objectStore(STORE_DOCUMENTS).delete('current_content');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

const PROTECTED_LOCAL_STORAGE_KEYS = new Set([
  'wordpad_autosave_enabled',
  'wordpad_local_gemini_api_key',
]);

/**
 * Clean all temporary/document caches from localStorage while preserving:
 * - User-learned Spell Check v2 dictionaries (word_spell_v2_*)
 * - User-owned local Gemini API key (wordpad_local_gemini_api_key)
 * - AutoSave toggle preference (wordpad_autosave_enabled)
 */
export function cleanAllLocalDocumentCaches(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const explicitKeys = [
      STORAGE_KEY_CONTENT,
      STORAGE_KEY_SETTINGS,
      STORAGE_KEY_IDB_TS,
      STORAGE_KEY_LOCAL_TS,
      'word_doc_snapshots',
      'word_doc_cached_snapshot',
      'wordpad_json_backup_cache',
      'wordpad_markdown_cache',
      'wordpad_image_library',
      'wordpad_recent_symbols',
      'word_image_wizard_temp',
    ];
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (
        k &&
        k.startsWith('wordpad_') &&
        !PROTECTED_LOCAL_STORAGE_KEYS.has(k)
      ) {
        localStorage.removeItem(k);
      }
    }
    explicitKeys.forEach((k) => {
      if (!PROTECTED_LOCAL_STORAGE_KEYS.has(k)) {
        localStorage.removeItem(k);
      }
    });
  } catch {
    // ignore
  }
}

/**
 * Fallback helper for writing to localStorage safely.
 */
function fallbackSaveToLocalStorage(key: string, value: string): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      return true;
    }
  } catch (err: any) {
    console.warn('LocalStorage quota limit reached:', err);
    throw err; // Re-throw to allow catch & error notification
  }
  return false;
}
