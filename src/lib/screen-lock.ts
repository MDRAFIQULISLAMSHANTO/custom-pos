import { LOCK_COOKIE } from "./lock-cookie";

/**
 * The idle lock, shared by every tab of this browser and tied to the signed-in
 * session. Only the PIN or password lifts it; a new sign-in has a new session,
 * so a lock left from the one before no longer applies. A refresh, a new tab
 * or a visit to /login does not open a locked counter.
 */
const KEY = "pos:locked";
const ACTIVE = "pos:active";
const SESSION = "pos:session";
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
    // The server reads this one: a locked tab loaded again gets the lock and not the page (proxy.ts).
    document.cookie = `${LOCK_COOKIE}=${session ?? ""}; path=/; samesite=lax${session ? "" : "; max-age=0"}`;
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
  /**
   * Tabs share one sign-in. When another tab signs somebody else in, this one
   * still shows the person before, so it is told to load again.
   */
  follow(session: string, reload: () => void) {
    try { window.localStorage.setItem(SESSION, session); } catch { /* the heartbeat ends the old session */ }
    const other = (e: StorageEvent) => {
      if (e.key === SESSION && e.newValue && e.newValue !== session) reload();
    };
    window.addEventListener("storage", other);
    return () => window.removeEventListener("storage", other);
  },
  /** Work in one tab keeps the others awake. */
  touch: (at: number) => {
    try { window.localStorage.setItem(ACTIVE, String(at)); } catch { /* each tab keeps its own time */ }
  },
  lastTouch: () => Number(read(ACTIVE)) || 0,
};
