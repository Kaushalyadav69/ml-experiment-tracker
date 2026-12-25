// Day or night. The choice is kept in this browser, and the 3D scenes listen for changes.
import { useSyncExternalStore } from 'react';

export type Theme = 'night' | 'day';
const listeners = new Set<() => void>();
let now: Theme = (() => { try { return localStorage.getItem('theme') === 'day' ? 'day' : 'night'; } catch { return 'night'; } })();
const apply = () => {
  document.documentElement.dataset.theme = now;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', now === 'day' ? '#dfe4e5' : '#090c0e');
};
apply();

export const theme = () => now;
export const onTheme = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export function setTheme(next: Theme) {
  now = next; apply();
  try { localStorage.setItem('theme', next); } catch { /* storage may be blocked */ }
  listeners.forEach(f => f());
}
export const useTheme = () => useSyncExternalStore(onTheme, theme);
