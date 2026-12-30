import { onAuthStateChanged, signInAnonymously, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from './firebase';

const PIN_PEPPER = 'badi-darts-v1:';
const LOCAL_DEVICE_UID_KEY = 'badi_darts_local_device_uid';

export type DeviceAccessState = 'local' | 'approved' | 'locked';

export function getCurrentDeviceUid(): string {
  if (isFirebaseConfigured && auth?.currentUser?.uid) {
    return auth.currentUser.uid;
  }
  if (typeof window === 'undefined') return 'local-device';
  try {
    let localUid = window.localStorage.getItem(LOCAL_DEVICE_UID_KEY);
    if (!localUid) {
      localUid = `local-${crypto.randomUUID()}`;
      window.localStorage.setItem(LOCAL_DEVICE_UID_KEY, localUid);
    }
    return localUid;
  } catch {
    return 'local-device';
  }
}

export async function hashClubPin(pin: string): Promise<string> {
  const normalized = pin.trim();
  const data = new TextEncoder().encode(`${PIN_PEPPER}${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function waitForInitialAuthUser(): Promise<User | null> {
  if (!auth) return Promise.resolve(null);
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(
      auth!,
      (user) => {
        unsub();
        resolve(user);
      },
      () => {
        unsub();
        resolve(null);
      }
    );
  });
}

export async function ensureAnonymousUser(): Promise<User | null> {
  if (!auth) return null;
  const existing = await waitForInitialAuthUser();
  if (existing) return existing;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export async function checkDeviceAccess(): Promise<DeviceAccessState> {
  if (!isFirebaseConfigured || !db || !auth) {
    return 'local';
  }

  try {
    const user = await ensureAnonymousUser();
    if (!user) return 'locked';
    const memberSnap = await getDoc(doc(db, 'members', user.uid));
    return memberSnap.exists() ? 'approved' : 'locked';
  } catch {
    return 'locked';
  }
}

export async function unlockDeviceWithPin(
  pin: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseConfigured || !db || !auth) {
    return { ok: true };
  }

  const trimmed = pin.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    return { ok: false, error: 'Bitte 6 Ziffern eingeben.' };
  }

  try {
    const user = await ensureAnonymousUser();
    if (!user) {
      return { ok: false, error: 'Anonyme Anmeldung fehlgeschlagen.' };
    }

    const pinHash = await hashClubPin(trimmed);
    const epoch = Timestamp.fromMillis(0);

    await setDoc(doc(db, 'members', user.uid), {
      uid: user.uid,
      pin_hash: pinHash,
      created_at: serverTimestamp(),
      last_player_at: epoch,
      last_match_at: epoch,
    });

    return { ok: true };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
    if (code.includes('permission-denied')) {
      return { ok: false, error: 'Falscher Club-PIN.' };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Prüfung fehlgeschlagen.',
    };
  }
}

/**
 * Verifies the 6-digit Club-/Admin-PIN against the current device's own
 * `/members/{uid}.pin_hash` document (readable by owner; no PIN hardcoded).
 */
export async function verifyClubPinForAdmin(
  pin: string
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = pin.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    return { ok: false, error: 'Bitte 6 Ziffern eingeben.' };
  }

  if (!isFirebaseConfigured || !db || !auth) {
    return { ok: true };
  }

  try {
    const user = await ensureAnonymousUser();
    if (!user) {
      return { ok: false, error: 'Nicht angemeldet.' };
    }
    const memberSnap = await getDoc(doc(db, 'members', user.uid));
    if (!memberSnap.exists()) {
      return { ok: false, error: 'Gerät ist nicht freigeschaltet.' };
    }
    const expectedHash = memberSnap.data()?.pin_hash;
    const providedHash = await hashClubPin(trimmed);
    if (typeof expectedHash === 'string' && expectedHash === providedHash) {
      return { ok: true };
    }
    return { ok: false, error: 'Falscher Admin-/Club-PIN.' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'PIN-Prüfung fehlgeschlagen.',
    };
  }
}

let cachedPinHash: string | null = null;

/**
 * Reads and caches the current device's verified Club-PIN SHA-256 hash
 * from its own `/members/{uid}` document (used only to authenticate with
 * the optional Cloudflare TTS-Proxy Worker; no plaintext PIN exposed).
 */
export async function getVerifiedMemberPinHash(): Promise<string | null> {
  if (cachedPinHash) return cachedPinHash;
  if (!isFirebaseConfigured || !db || !auth) return null;
  try {
    const user = await ensureAnonymousUser();
    if (!user) return null;
    const snap = await getDoc(doc(db, 'members', user.uid));
    if (!snap.exists()) return null;
    const hash = snap.data()?.pin_hash;
    if (typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash)) {
      cachedPinHash = hash;
      return hash;
    }
  } catch {
    // Ignore read errors
  }
  return null;
}
