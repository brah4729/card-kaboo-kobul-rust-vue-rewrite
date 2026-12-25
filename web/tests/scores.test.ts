import { describe, expect, it } from 'vitest';
import type { Projection } from '@/generated/Projection';
import { roundPoints, winsLabel } from '@/lib/scores';

const view = (roundResult: unknown) => ({ roundResult }) as unknown as Projection;

describe('roundPoints', () => {
  it('is unknown while the round is being played', () => {
    expect(roundPoints(view(null), 'p1')).toBeNull();
  });

  it('is the value of the cards once the round is revealed, zero and below included', () => {
    const v = view({ totals: { p1: 8, p2: 0, p3: -2 } });
    expect(['p1', 'p2', 'p3'].map((id) => roundPoints(v, id))).toEqual([8, 0, -2]);
  });
});

describe('winsLabel', () => {
  it('counts rounds won in this room', () => {
    expect([0, 1, 2].map(winsLabel)).toEqual(['0 wins', '1 win', '2 wins']);
  });
});
