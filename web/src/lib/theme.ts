import { readonly, ref } from 'vue';

/**
 * Light or dark, for the page and its menus. Never for the cards: those use
 * their own `--c-card-*` tokens, which no theme overrides (AGENTS.md §8).
 *
 * Follows the device until the player picks one; the pick is remembered on this
 * device, best-effort like every other storage read here (private windows throw).
 */
const KEY = 'kaboo.theme';

function stored(): boolean | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'dark' ? true : value === 'light' ? false : null;
  } catch {
    return null;
  }
}

const system = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let choice = stored();
const current = ref(false);

function apply(on: boolean): void {
  current.value = on;
  const root = document.documentElement;
  root.dataset.theme = on ? 'dark' : 'light';
  // The browser's own bar follows the page.
  const bg = getComputedStyle(root).getPropertyValue('--c-bg').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}

system?.addEventListener('change', (event) => {
  if (choice === null) apply(event.matches);
});
apply(choice ?? system?.matches ?? false);

/** Whether the page is dark right now. Read-only: change it with `setDark`. */
export const dark = readonly(current);

export function setDark(on: boolean): void {
  choice = on;
  apply(on);
  try {
    localStorage.setItem(KEY, on ? 'dark' : 'light');
  } catch {
    // Not remembered. The switch still works for this visit.
  }
}
