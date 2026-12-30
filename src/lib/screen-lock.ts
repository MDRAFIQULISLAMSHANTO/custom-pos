/**
 * The idle lock, kept for the browser tab. Held in memory only, a page refresh
 * would open a locked counter without the PIN.
 */
const KEY = "pos:locked";
const listeners = new Set<() => void>();

export const screenLock = {
  get: () => window.sessionStorage.getItem(KEY) === "1",
  set(locked: boolean) {
    if (locked) window.sessionStorage.setItem(KEY, "1");
    else window.sessionStorage.removeItem(KEY);
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};
