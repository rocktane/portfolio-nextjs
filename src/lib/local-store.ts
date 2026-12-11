import { useSyncExternalStore } from "react";

/** A local visitor workspace. Invalid or unavailable storage never prevents editing. */
export function createLocalStore<T>(
  key: string,
  initial: T,
  validate: (value: unknown) => value is T,
  /** Brings a stored value up to date with the current code (e.g. new defaults). */
  upgrade: (value: T) => T = (value) => value,
) {
  let current = initial;
  let observed: string | null | undefined;
  const listeners = new Set<() => void>();
  function snapshot() {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== observed) {
        observed = raw;
        if (raw === null) current = initial;
        else {
          try {
            const parsed: unknown = JSON.parse(raw);
            current = validate(parsed) ? upgrade(parsed) : initial;
          } catch {
            current = initial;
          }
        }
      }
    } catch {
      /* Keep the in-memory workspace when storage is denied. */
    }
    return current;
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }
  /**
   * Stores a value. When storage is denied the value is kept in memory for
   * this visit, unless `strict`: then nothing changes and false is returned.
   */
  function set(value: T, { strict = false } = {}) {
    let persisted = true;
    try {
      const raw = JSON.stringify(value);
      localStorage.setItem(key, raw);
      observed = raw;
    } catch {
      persisted = false;
      if (strict) return false;
    }
    current = value;
    listeners.forEach((listener) => listener());
    return persisted;
  }
  /** Forgets the stored value: the store falls back to `initial`. */
  function reset() {
    current = initial;
    try {
      localStorage.removeItem(key);
      observed = null;
    } catch {
      /* Storage denied: the in-memory value is reset all the same. */
    }
    listeners.forEach((listener) => listener());
  }
  return {
    useValue: () => useSyncExternalStore(subscribe, snapshot, () => initial),
    get: snapshot,
    subscribe,
    set,
    reset,
    initial,
  };
}
