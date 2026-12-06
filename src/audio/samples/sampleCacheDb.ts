import type { SamplePackSource } from './soundfontMap';

const DB_NAME = 'music_builder_sample_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'soundfonts';

export interface CachedSoundfontRecord {
  key: string;
  kit: SamplePackSource;
  soundfontName: string;
  byteLength: number;
  cachedAt: number;
  notes: Record<number, ArrayBuffer>;
}

export interface SampleCacheSummary {
  instrumentCount: number;
  totalBytes: number;
  keys: string[];
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export function makeSoundfontCacheKey(kit: SamplePackSource, soundfontName: string): string {
  return `${kit}:${soundfontName}`;
}

export async function readCachedSoundfont(
  kit: SamplePackSource,
  soundfontName: string,
): Promise<CachedSoundfontRecord | null> {
  const db = await openCacheDb();
  if (!db) return null;
  const key = makeSoundfontCacheKey(kit, soundfontName);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result as CachedSoundfontRecord | undefined;
        if (val && val.notes && typeof val.notes === 'object') {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCachedSoundfont(record: CachedSoundfontRecord): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getSampleCacheSummary(): Promise<SampleCacheSummary> {
  const db = await openCacheDb();
  if (!db) {
    return { instrumentCount: 0, totalBytes: 0, keys: [] };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as CachedSoundfontRecord[] | undefined) ?? [];
        let totalBytes = 0;
        const keys: string[] = [];
        for (const item of items) {
          totalBytes += item.byteLength || 0;
          keys.push(item.key);
        }
        resolve({
          instrumentCount: items.length,
          totalBytes,
          keys,
        });
      };
      req.onerror = () => resolve({ instrumentCount: 0, totalBytes: 0, keys: [] });
    } catch {
      resolve({ instrumentCount: 0, totalBytes: 0, keys: [] });
    }
  });
}

export async function clearAllCachedSoundfonts(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
