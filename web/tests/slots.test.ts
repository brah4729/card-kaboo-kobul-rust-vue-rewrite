import { describe, expect, it } from 'vitest';
import { openSlot, shownSlots } from '@/lib/slots';

const hand = [
  { index: 0, occupied: true },
  { index: 1, occupied: false },
  { index: 2, occupied: true },
];
const tap = (awaitingPlacement: boolean) => ({
  playerId: 'p2',
  deadline: 0,
  awaitingPlacement,
  source: { playerId: 'p1', slot: 1 },
});

describe('shownSlots', () => {
  it('closes the gap a removed card leaves, keeping the order and the numbers', () => {
    expect(shownSlots(hand, null).map((s) => s.index)).toEqual([0, 2]);
  });

  it('keeps the spot open while the tapper may still put a card in it', () => {
    expect(shownSlots(hand, 1).map((s) => s.index)).toEqual([0, 1, 2]);
  });
});

describe('openSlot', () => {
  it('is the slot a tap just emptied, and only for its owner', () => {
    expect(openSlot(tap(true), 'p1')).toBe(1);
    expect(openSlot(tap(true), 'p2')).toBeNull();
  });

  it('is nothing once the tap is settled', () => {
    expect(openSlot(tap(false), 'p1')).toBeNull();
    expect(openSlot(null, 'p1')).toBeNull();
  });
});
