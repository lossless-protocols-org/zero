import {StorageService} from './storage';

/**
 * One shape for every MMKV-backed preference (M11, v2.7.1): the value is read
 * once and cached (S5: some are read per list row), `set` is the only writer,
 * and `subscribe` lets `usePreference` (src/hooks) re-render on every change.
 *
 * The stored form differs per key for historical reasons, so each preference
 * names how its value is stored; a missing or unrecognised value reads as the
 * fallback.
 */
interface StoredForm<T> {
  read: (key: string) => T | undefined;
  write: (key: string, value: T) => void;
}

export interface MmkvPreference<T> {
  get: () => T;
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
  /** Drops the cache so the next read goes to MMKV. */
  invalidate: () => void;
}

/** A plain string limited to `values`. */
export const oneOf = <T extends string>(values: readonly T[]): StoredForm<T> => ({
  read: key => {
    const raw = StorageService.getItemSync(key);
    return values.find(v => v === raw);
  },
  write: (key, value) => StorageService.setItemSync(key, value),
});

/** MMKV's native boolean. */
export const booleanValue: StoredForm<boolean> = {
  read: key => (StorageService.contains(key) ? StorageService.getBoolean(key) : undefined),
  write: (key, value) => StorageService.setBoolean(key, value),
};

/** A boolean stored as the JSON text "true" / "false". */
export const jsonBooleanValue: StoredForm<boolean> = {
  read: key => {
    const raw = StorageService.getItemSync(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return undefined;
  },
  write: (key, value) => StorageService.setItemSync(key, JSON.stringify(value)),
};

/** A string, or no key at all for null. */
export const optionalString: StoredForm<string | null> = {
  read: key => StorageService.getItemSync(key) || null,
  write: (key, value) => {
    if (value) {
      StorageService.setItemSync(key, value);
    } else {
      StorageService.removeItemSync(key);
    }
  },
};

/** A whole number ≥ 0, stored as its decimal text. */
export const wholeNumber: StoredForm<number> = {
  read: key => {
    const value = Number.parseInt(StorageService.getItemSync(key) ?? '', 10);
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  },
  write: (key, value) => StorageService.setItemSync(key, String(Math.max(0, Math.round(value)))),
};

/** Every preference made here, so a change to MMKV behind their backs (a wipe) reaches them all. */
const reloaders = new Set<() => void>();

/**
 * Drops every preference's cache after MMKV was changed without `set` (Delete all data, a fresh
 * start): each reads storage again, or its fallback, and subscribers hear of a value that changed.
 * Every preference is reloaded even when a listener throws, so none keeps a wiped value (automatic
 * backup "on" after a wipe); then the first failure is thrown for the caller to log, with a count
 * of any others.
 */
export const reloadAllPreferences = (): void => {
  const failures: unknown[] = [];
  reloaders.forEach(reload => {
    try {
      reload();
    } catch (thrown) {
      failures.push(thrown);
    }
  });
  const [first] = failures;
  if (failures.length === 1) {
    throw first;
  }
  if (failures.length > 1) {
    throw new Error(`${failures.length} preferences failed to reload; the first: ${String(first)}`, {cause: first});
  }
};

export const createMmkvPreference = <T>(key: string, form: StoredForm<T>, fallback: T): MmkvPreference<T> => {
  const listeners = new Set<() => void>();
  let cached: {value: T} | undefined;

  const get = (): T => {
    if (!cached) {
      cached = {value: form.read(key) ?? fallback};
    }
    return cached.value;
  };

  reloaders.add(() => {
    if (!cached) {
      return; // never read: the next read goes to MMKV anyway
    }
    const before = cached;
    cached = undefined;
    // An equal value (a kept key) keeps its identity, so nothing re-renders for it.
    if (JSON.stringify(get()) === JSON.stringify(before.value)) {
      cached = before;
      return;
    }
    listeners.forEach(listener => listener());
  });

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  return {
    get,
    set: value => {
      form.write(key, value);
      cached = {value};
      listeners.forEach(listener => listener());
    },
    subscribe,
    invalidate: () => {
      cached = undefined;
    },
  };
};
