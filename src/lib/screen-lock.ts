/**
 * The idle lock, shared by every tab of this browser and tied to the signed-in
 * session. Only the PIN or password lifts it; a new sign-in has a new session,
 * so a lock left from the one before no longer applies. A refresh, a new tab
 * or a visit to /login does not open a locked counter.
 */
const KEY = "pos:locked";
const ACTIVE = "pos:active";
const listeners = new Set<() => void>();

const read = (key: string) => {
  try { return window.localStorage.getItem(key); } catch { return null; }
};
// Where storage is blocked the lock still holds for as long as the page does.
let fallback: string | null = null;

export const screenLock = {
  /** The session that is locked, if any. */
  get: () => read(KEY) ?? fallback,
  set(session: string | null) {
    fallback = session;
    try {
      if (session) window.localStorage.setItem(KEY, session);
      else window.localStorage.removeItem(KEY);
    } catch { /* fallback holds it */ }
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    // Another tab locked or unlocked.
    const other = (e: StorageEvent) => {
      if (e.key !== KEY) return;
      fallback = e.newValue;
      listener();
    };
    listeners.add(listener);
    window.addEventListener("storage", other);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", other);
    };
  },
  /** Work in one tab keeps the others awake. */
  touch: (at: number) => {
    try { window.localStorage.setItem(ACTIVE, String(at)); } catch { /* each tab keeps its own time */ }
  },
  lastTouch: () => Number(read(ACTIVE)) || 0,
};
