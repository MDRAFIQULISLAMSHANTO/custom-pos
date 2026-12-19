"use client";

import { useMemo, useSyncExternalStore } from "react";

const EVENT = "stored-change";

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Choices this device remembers, such as which label printer stands beside it. */
export function useStored<T extends object>(key: string, initial: T): [T, (patch: Partial<T>) => void] {
  const raw = useSyncExternalStore(
    (changed) => {
      window.addEventListener(EVENT, changed);
      window.addEventListener("storage", changed);
      return () => {
        window.removeEventListener(EVENT, changed);
        window.removeEventListener("storage", changed);
      };
    },
    () => read(key),
    () => null,
  );
  const value = useMemo<T>(() => {
    try {
      return { ...initial, ...(JSON.parse(raw ?? "{}") as Partial<T>) };
    } catch {
      return initial;
    }
  }, [raw, initial]);
  const set = (patch: Partial<T>) => {
    try {
      window.localStorage.setItem(key, JSON.stringify({ ...value, ...patch }));
    } catch {
      // Storage is blocked: the defaults stay.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [value, set];
}
