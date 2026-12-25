import type { TapView } from '@/generated/TapView';

/**
 * Which slots of a hand are drawn. The engine never renumbers a slot, so a card
 * keeps its number for the whole round; the table closes the gap an emptied one
 * leaves (owner's rule, 2026-12-25). The one gap that shows is a spot the
 * tapper may still put a card in.
 */
export function shownSlots<T extends { index: number; occupied: boolean }>(hand: T[], open: number | null): T[] {
  return hand.filter((slot) => slot.occupied || slot.index === open);
}

/** The slot of this player that a tap just emptied and may still fill, if any. */
export function openSlot(tap: TapView | null, playerId: string): number | null {
  return tap?.awaitingPlacement && tap.source?.playerId === playerId ? tap.source.slot : null;
}
