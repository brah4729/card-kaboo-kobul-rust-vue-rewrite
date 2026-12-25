import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The module decides once, at load, so each case loads it fresh. */
async function load(system: 'dark' | 'light', stored?: string) {
  vi.resetModules();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  if (stored !== undefined) localStorage.setItem('kaboo.theme', stored);
  let changed: ((e: { matches: boolean }) => void) | undefined;
  vi.stubGlobal('matchMedia', () => ({
    matches: system === 'dark',
    addEventListener: (_: string, fn: typeof changed) => (changed = fn),
  }));
  const theme = await import('@/lib/theme');
  return { ...theme, systemTurns: (dark: boolean) => changed?.({ matches: dark }) };
}

const applied = () => document.documentElement.dataset.theme;

describe('theme', () => {
  beforeEach(() => vi.unstubAllGlobals());

  it('follows the device until the player chooses', async () => {
    const t = await load('dark');
    expect(t.dark.value).toBe(true);
    expect(applied()).toBe('dark');
    t.systemTurns(false);
    expect(applied()).toBe('light');
  });

  it('remembers a choice, and the device no longer overrides it', async () => {
    const t = await load('light');
    t.setDark(true);
    expect(applied()).toBe('dark');
    expect(localStorage.getItem('kaboo.theme')).toBe('dark');
    t.systemTurns(false);
    expect(applied()).toBe('dark');
  });

  it('starts from the remembered choice, not the device', async () => {
    expect((await load('dark', 'light')).dark.value).toBe(false);
    expect((await load('light', 'dark')).dark.value).toBe(true);
  });

  it('ignores a stored value it does not know', async () => {
    expect((await load('dark', 'purple')).dark.value).toBe(true);
  });
});
