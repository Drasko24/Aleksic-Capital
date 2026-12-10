'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Saved properties persisted in localStorage (no account required).
 * Exposed through useSyncExternalStore so every SaveButton, the header
 * counter and the Saved page stay in sync — including across browser tabs.
 */
const STORAGE_KEY = 'ac:saved-properties:v1';
const EMPTY: readonly string[] = Object.freeze([]);

let cache: readonly string[] | null = null;
const listeners = new Set<() => void>();

function read(): readonly string[] {
  if (cache) return cache;
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    cache = Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(ids: readonly string[]) {
  cache = ids;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage may be unavailable (private mode / quota); keep in-memory state.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

const getServerSnapshot = () => EMPTY;

export function useSavedIds(): readonly string[] {
  return useSyncExternalStore(subscribe, read, getServerSnapshot);
}

/** True after hydration; lets the Saved page distinguish "loading" from "empty". */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
const noopSubscribe = () => () => {};

export function useSavedProperty(id: string) {
  const ids = useSavedIds();
  const isSaved = ids.includes(id);
  const toggle = useCallback(() => {
    const current = read();
    write(current.includes(id) ? current.filter((v) => v !== id) : [id, ...current]);
  }, [id]);
  return { isSaved, toggle };
}

export function removeSaved(id: string) {
  write(read().filter((v) => v !== id));
}

export function clearSaved() {
  write([]);
}
