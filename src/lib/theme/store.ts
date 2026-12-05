'use client';

import { useSyncExternalStore } from 'react';
import { THEME_STORAGE_KEY, type Theme } from './theme';

/** The DOM attribute is the source of truth (set before paint by THEME_INIT_SCRIPT). */
const listeners = new Set<() => void>();

function read(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'night' ? 'night' : 'day';
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) {
      applyTheme(event.newValue === 'night' ? 'night' : 'day');
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'night') root.setAttribute('data-theme', 'night');
  else root.removeAttribute('data-theme');
  listeners.forEach((l) => l());
}

export function setTheme(theme: Theme) {
  const root = document.documentElement;
  // Short-lived class enabling the colour cross-fade only for user-initiated switches.
  root.classList.add('theme-transition');
  window.setTimeout(() => root.classList.remove('theme-transition'), 450);
  applyTheme(theme);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage unavailable (private mode): the theme still applies for this page view.
  }
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => 'day');
}
