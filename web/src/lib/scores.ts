import type { Projection } from '@/generated/Projection';

/**
 * What a player's cards came to this round, or `null` while it is being played.
 * The server only sends totals once the round is revealed; nothing adds up a
 * hand here.
 */
export function roundPoints(view: Projection, playerId: string): number | null {
  return view.roundResult?.totals[playerId] ?? null;
}

export function winsLabel(wins: number): string {
  return wins === 1 ? '1 win' : `${wins} wins`;
}
