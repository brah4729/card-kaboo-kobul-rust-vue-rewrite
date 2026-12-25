import type { Projection } from '@/generated/Projection';

/** What the status line says, and how long is left. Pure: every fact is the server's. */

/** Whole seconds until `deadline`, never below 0. `null` when no clock is running. */
export function secondsLeft(deadline: number, now: number): number | null {
  if (deadline <= 0) return null;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** What the opening look still allows. */
export function peekHint(view: Projection): string {
  if (view.peeksLeft === 0) return 'Remember your cards';
  return view.peeksLeft === 1 ? 'Look at 1 more card' : `Look at any ${view.peeksLeft} cards`;
}

/** What to tap for a swap, and why some of your cards cannot be picked yet. */
export function swapHint(view: Projection): string {
  const cards = view.players.find((p) => p.id === view.youId)?.handCount ?? 0;
  return view.swappableSlots.length < cards
    ? 'First turn: you cannot swap a card you looked at. Tap another one.'
    : 'Tap one of your cards to replace it with the one you drew.';
}

export function statusText(view: Projection): string {
  const name = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? '?';

  if (view.phase === 'peek') return peekHint(view);
  if (view.phase === 'reveal') return 'Reveal';
  if (view.phase === 'gameOver') return 'Game over';
  if (view.phase === 'finalSwap') return `${name(view.turnPlayerId)} drew the last card`;
  if (view.tap) {
    const who = view.tap.playerId === view.youId ? 'You' : name(view.tap.playerId);
    return `${who} tapped — pick a matching card`;
  }
  const turn = view.turnPlayerId === view.youId ? 'Your turn' : `${name(view.turnPlayerId)}'s turn`;
  return view.effect ? `${turn} · effect in play` : turn;
}
