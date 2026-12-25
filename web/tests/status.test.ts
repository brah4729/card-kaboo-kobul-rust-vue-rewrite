import { describe, expect, it } from 'vitest';
import type { Projection } from '@/generated/Projection';
import { peekHint, swapHint, secondsLeft, statusText } from '@/lib/status';

function view(overrides: Partial<Projection> = {}): Projection {
  return {
    youId: 'p1',
    phase: 'turnStart',
    turnPlayerId: 'p2',
    tap: null,
    effect: null,
    peeksLeft: 0,
    players: [
      { id: 'p1', name: 'Ana', hand: [] },
      { id: 'p2', name: 'Bo', hand: [] },
    ],
    ...overrides,
  } as unknown as Projection;
}

describe('secondsLeft', () => {
  it('rounds up, so the last second still reads 1', () => {
    expect(secondsLeft(30_000, 0)).toBe(30);
    expect(secondsLeft(30_000, 29_001)).toBe(1);
  });

  it('stays at 0 once the deadline has passed, while the server catches up', () => {
    expect(secondsLeft(30_000, 31_000)).toBe(0);
  });

  it('is null when no clock is running', () => {
    expect(secondsLeft(0, 5_000)).toBeNull();
  });
});

describe('peekHint', () => {
  const peek = (peeksLeft: number) => view({ phase: 'peek', peeksLeft });

  it('counts the looks down from what the server still allows', () => {
    expect(peekHint(peek(2))).toBe('Look at any 2 cards');
    expect(peekHint(peek(1))).toBe('Look at 1 more card');
    expect(peekHint(peek(0))).toBe('Remember your cards');
  });
});

describe('swapHint', () => {
  const hand = (swappableSlots: number[]) =>
    view({ swappableSlots, players: [{ id: 'p1', name: 'Ana', handCount: 4 }] as unknown as Projection['players'] });

  it('says why a card you looked at cannot be picked on your first turn', () => {
    expect(swapHint(hand([0, 1]))).toContain('First turn');
    expect(swapHint(hand([0, 1, 2, 3]))).not.toContain('First turn');
  });
});

describe('statusText', () => {
  it('says whose move it is', () => {
    expect(statusText(view())).toBe("Bo's turn");
    expect(statusText(view({ turnPlayerId: 'p1' }))).toBe('Your turn');
  });

  it('asks for the opening look during the peek', () => {
    expect(statusText(view({ phase: 'peek' }))).toBe('Remember your cards');
  });
});
