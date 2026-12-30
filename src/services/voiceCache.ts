import { getVerifiedMemberPinHash } from './access';
import { getAppSettings } from './settings';

export type VoiceLang = 'de' | 'en';

const DB_NAME = 'badi_darts_voice_cache_v1';
const STORE_NAME = 'names';
const DB_VERSION = 1;

const inFlightRequests = new Map<string, Promise<ArrayBuffer | null>>();

function normalizeNameKey(name: string, lang: VoiceLang): string {
  return `${lang}:${name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedNameAudio(
  name: string,
  lang: VoiceLang
): Promise<ArrayBuffer | null> {
  const clean = name.trim();
  if (!clean) return null;
  const db = await openDb();
  if (!db) return null;

  const key = normalizeNameKey(clean, lang);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const val = req.result;
        resolve(val instanceof ArrayBuffer ? val.slice(0) : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putCachedNameAudio(
  name: string,
  lang: VoiceLang,
  buffer: ArrayBuffer
): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const key = normalizeNameKey(name, lang);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(buffer.slice(0), key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Returns a cached studio name clip from IndexedDB, or fetches it ONCE
 * from the configured Cloudflare Worker TTS-Proxy and persists it permanently.
 */
export async function ensureNameAudioCached(
  name: string,
  lang: VoiceLang,
  workerUrlOverride?: string
): Promise<ArrayBuffer | null> {
  const clean = name.trim();
  if (!clean) return null;

  const existing = await getCachedNameAudio(clean, lang);
  if (existing) return existing;

  const workerUrl = (workerUrlOverride ?? getAppSettings().ttsWorkerUrl ?? '').trim().replace(/\/+$/, '');
  if (!workerUrl) return null;

  const key = normalizeNameKey(clean, lang);
  const running = inFlightRequests.get(key);
  if (running) return running;

  const task = (async () => {
    try {
      const pinHash = await getVerifiedMemberPinHash();
      if (!pinHash) return null;

      const res = await fetch(`${workerUrl}/tts/name`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Club-Pin-Hash': pinHash,
        },
        body: JSON.stringify({ name: clean, lang }),
      });

      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 256) return null;
      await putCachedNameAudio(clean, lang, buf);
      return buf;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, task);
  return task;
}

/**
 * Prefetches studio voice clips for all human players in a match silently in background.
 */
export async function prefetchMatchPlayerVoices(
  names: ReadonlyArray<string | undefined>,
  lang: VoiceLang
): Promise<void> {
  const workerUrl = (getAppSettings().ttsWorkerUrl ?? '').trim();
  if (!workerUrl) return;
  const unique = Array.from(
    new Set(names.map((n) => (n ?? '').trim()).filter((n) => n.length > 0))
  );
  await Promise.allSettled(unique.map((name) => ensureNameAudioCached(name, lang, workerUrl)));
}
