import { describe, expect, it } from 'vitest';
import type { PlayerView } from '@/generated/PlayerView';
import type { PublicCard } from '@/generated/PublicCard';
import { FACE_DOWN, FACE_UP, layoutTable, pileHeight, type LayoutView } from '@/lib/table3d/layout';

const card = (id: number): PublicCard => ({ id, rank: 'K', suit: 'S', red: false, value: 13 });

function player(id: string, n = 4, opts: { empty?: number[]; face?: number[] } = {}): PlayerView {
  return {
    id,
    name: id.toUpperCase(),
    seat: 0,
    connected: true,
    hand: Array.from({ length: n }, (_, index) => ({
      index,
      occupied: !opts.empty?.includes(index),
      gen: 0,
      face: opts.face?.includes(index) ? card(index) : null,
    })),
    handCount: n,
    score: 0,
    ready: false,
    calledKaboo: false,
    counterKaboo: false,
    finalTurnDone: false,
    isTurn: false,
  };
}

function view(players: PlayerView[], extra: Partial<LayoutView> = {}): LayoutView {
  return {
    youId: 'p1',
    players,
    drawn: null,
    heldCard: null,
    tap: null,
    turnPlayerId: 'p1',
    drawPileCount: 40,
    discardCount: 1,
    discardTop: card(7),
    ...extra,
  };
}

describe('layoutTable', () => {
  it('puts your own row nearest the viewer, card 1 on the left', () => {
    const l = layoutTable(view([player('p1'), player('p2')]));
    const mine = [0, 1, 2, 3].map((i) => l.places.get(`slot:p1:${i}`)!);
    const theirs = l.places.get('slot:p2:0')!;
    expect(mine.every((p) => p.z > theirs.z)).toBe(true);
    expect(mine[0]!.x).toBeLessThan(mine[3]!.x);
  });

  it('lays face-down cards face down, and only public faces face up', () => {
    const l = layoutTable(view([player('p1'), player('p2', 4, { face: [2] })]));
    expect(l.places.get('slot:p1:0')!.pitch).toBe(FACE_DOWN);
    expect(l.places.get('slot:p2:2')!.pitch).toBe(FACE_UP);
  });

  it('closes the gap when a card leaves a hand, and centres what is left', () => {
    const l = layoutTable(view([player('p1', 4, { empty: [1] }), player('p2')]));
    const [a, c, d] = [0, 2, 3].map((i) => l.places.get(`slot:p1:${i}`)!);
    expect(l.places.has('slot:p1:1')).toBe(false);
    expect(l.empties.size).toBe(0);
    expect(c!.x - a!.x).toBeCloseTo(d!.x - c!.x);
    expect(a!.x + d!.x).toBeCloseTo(0);
  });

  it('keeps the spot open while the tapper may still put a card in it', () => {
    const tap = { playerId: 'p2', deadline: 0, awaitingPlacement: true, source: { playerId: 'p1', slot: 1 } };
    const l = layoutTable(view([player('p1', 4, { empty: [1] }), player('p2')], { tap }));
    expect(l.empties.has('slot:p1:1')).toBe(true);
  });

  it('gives every card at a full table its own spot', () => {
    const players = Array.from({ length: 8 }, (_, i) => player(`p${i + 1}`, 6));
    const l = layoutTable(view(players));
    const spots = [...l.places.entries()].filter(([k]) => k.startsWith('slot:')).map(([, p]) => p);
    expect(spots).toHaveLength(48);
    for (let i = 0; i < spots.length; i++) {
      for (let j = i + 1; j < spots.length; j++) {
        const d = Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.z - spots[j]!.z);
        expect(d).toBeGreaterThan(0.6);
      }
    }
  });

  it('holds your drawn card in your hand, and another player\'s at their seat', () => {
    const mine = layoutTable(view([player('p1'), player('p2')], { drawn: { by: 'p1', isYours: true, card: card(3) } }));
    expect(mine.places.get('drawn')!.held).toBe(true);
    const theirs = layoutTable(view([player('p1'), player('p2')], { drawn: { by: 'p2', isYours: false, card: null } }));
    const at = theirs.places.get('drawn')!;
    expect(at.held).toBeUndefined();
    expect(at.z).toBeLessThan(0);
  });

  it('has no draw spot once the pile is empty, and piles grow with their count', () => {
    expect(layoutTable(view([player('p1'), player('p2')], { drawPileCount: 0 })).places.has('draw')).toBe(false);
    expect(pileHeight(40)).toBeGreaterThan(pileHeight(10));
  });
});
