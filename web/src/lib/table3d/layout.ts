import type { Projection } from '@/generated/Projection';
import { placeKey } from '@/lib/flights';
import { openSlot, shownSlots } from '@/lib/slots';

/**
 * ============================================================================
 *  THE 3D TABLE, AS NUMBERS — where every card sits, with no Three.js in sight
 * ============================================================================
 *  World units: a card is 0.66 wide. The table is the plane y = 0, the viewer
 *  sits on +z looking towards -z, and the piles are at the origin.
 *
 *  A pose is a position, a yaw (turn about the vertical) and a pitch (tilt about
 *  the card's own width): `FACE_UP` lies flat showing the face, `FACE_DOWN` lies
 *  flat showing the back, and 0 stands the card upright with its face towards +z.
 *
 *  Pure, like `flights.ts`, and fed only from the projection: a face-down card
 *  has a pose and nothing else, so the 3D view knows no more than the 2D one.
 * ============================================================================
 */

export const CARD_W = 0.66;
export const CARD_H = 0.96;
export const CARD_T = 0.012;
/** Space between two cards in a hand. */
export const GAP = 0.14;
const STEP = CARD_W + GAP;
/** How much one card adds to the height of a pile. */
export const PILE_LAYER = 0.006;

export const FACE_UP = -Math.PI / 2;
export const FACE_DOWN = Math.PI / 2;

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /**
   * In the viewer's own hand, in front of the camera. The scene works the
   * world pose out from wherever the camera is; x/y/z here are only a fallback.
   */
  held?: boolean;
}

export interface Seat {
  id: string;
  name: string;
  you: boolean;
  /** Where the name label goes, just behind the row of cards. */
  labelX: number;
  labelZ: number;
}

export interface TableLayout {
  /** Keyed by `placeKey`: `slot:<player>:<n>`, `draw`, `discard`, `drawn`. */
  places: Map<string, Pose>;
  /** The spot a tapper may still put a card in. Any other gap closes up. */
  empties: Map<string, Pose>;
  seats: Seat[];
  drawHeight: number;
  discardHeight: number;
  /** The table's footprint on the floor, for fitting the camera. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export type LayoutView = Pick<
  Projection,
  'youId' | 'players' | 'drawn' | 'heldCard' | 'tap' | 'turnPlayerId' | 'drawPileCount' | 'discardCount' | 'discardTop'
>;

export const DRAW_X = -0.6;
export const DISCARD_X = 0.6;

/** How tall a pile of `count` cards stands. */
export const pileHeight = (count: number): number => Math.max(0, count) * PILE_LAYER;

/**
 * A small fixed twist for the discard top, so the pile looks thrown on rather
 * than stacked by a machine. From the card's id: the same card always lands
 * the same way, and a re-render never makes it twitch.
 */
export function discardTwist(id: number | undefined): number {
  if (id === undefined) return 0;
  return ((((id * 37) % 11) + 11) % 11 - 5) * 0.035;
}

/** The spread of the opponents' arc, in radians: wider with more of them, never round behind you. */
function spreadFor(opponents: number): number {
  return opponents <= 1 ? 0 : Math.min(0.75 * (opponents - 1), 4.2);
}

/** A row of `n` cards is this wide. */
const rowWidth = (n: number): number => Math.max(1, n) * STEP - GAP;

export function layoutTable(view: LayoutView): TableLayout {
  const places = new Map<string, Pose>();
  const empties = new Map<string, Pose>();
  const seats: Seat[] = [];

  const opponents = view.players.filter((p) => p.id !== view.youId);
  const you = view.players.find((p) => p.id === view.youId);
  const shown = new Map(view.players.map((p) => [p.id, shownSlots(p.hand, openSlot(view.tap, p.id))]));
  const widest = Math.max(4, ...[...shown.values()].map((slots) => slots.length));

  // The radius has to give neighbouring rows room: the chord between two seats
  // is 2R·sin(Δ/2), and it must clear the widest row plus a margin.
  const spread = spreadFor(opponents.length);
  const step = opponents.length > 1 ? spread / (opponents.length - 1) : 0;
  const needed = step > 0 ? (rowWidth(widest) + 0.6) / (2 * Math.sin(step / 2)) : 0;
  const radius = Math.max(2.2, needed);

  // One seat at angle θ: (R·sinθ, -R·cosθ), so θ = 0 is straight across and
  // θ = π is the viewer. A row runs along the tangent (cosθ, sinθ), card 1 on
  // the viewer's left, the way the 2D table and the other players count it.
  const seatAt = (theta: number, player: Projection['players'][number], isYou: boolean): void => {
    const cx = radius * Math.sin(theta);
    const cz = -radius * Math.cos(theta);
    // For the viewer the tangent is flipped, or their own card 1 would sit on the right.
    const tx = isYou ? 1 : Math.cos(theta);
    const tz = isYou ? 0 : Math.sin(theta);
    const yaw = isYou ? 0 : -theta;
    const slots = shown.get(player.id) ?? [];
    for (const [i, slot] of slots.entries()) {
      const offset = (i - (slots.length - 1) / 2) * STEP;
      const pose: Pose = { x: cx + tx * offset, y: CARD_T / 2, z: cz + tz * offset, yaw, pitch: FACE_DOWN };
      const key = placeKey({ zone: 'slot', playerId: player.id, slot: slot.index });
      if (slot.occupied) {
        // Face-up only when the projection says the face is public (the reveal).
        places.set(key, slot.face ? { ...pose, pitch: FACE_UP } : pose);
      } else {
        empties.set(key, { ...pose, y: 0.001, pitch: FACE_UP });
      }
    }
    // The label sits on the far side of the row from the piles, with room for
    // the chip: a seat across the table is seen foreshortened.
    const out = CARD_H / 2 + (isYou ? 0.32 : 0.5);
    seats.push({
      id: player.id,
      name: player.name,
      you: isYou,
      labelX: cx + Math.sin(theta) * out,
      labelZ: cz - Math.cos(theta) * out,
    });
  };

  if (you) seatAt(Math.PI, you, true);
  opponents.forEach((p, i) => seatAt(opponents.length > 1 ? -spread / 2 + i * step : 0, p, false));

  const drawHeight = pileHeight(view.drawPileCount);
  const discardHeight = pileHeight(view.discardCount);
  if (view.drawPileCount > 0) {
    places.set('draw', { x: DRAW_X, y: drawHeight + CARD_T / 2, z: 0, yaw: 0, pitch: FACE_DOWN });
  }
  if (view.discardTop) {
    places.set('discard', {
      x: DISCARD_X,
      y: discardHeight + CARD_T / 2,
      z: 0,
      yaw: discardTwist(view.discardTop.id),
      pitch: FACE_UP,
    });
  }

  const drawnPose = heldPose(view, radius);
  if (drawnPose) places.set('drawn', drawnPose);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const reach = CARD_H / 2;
  const grow = (x: number, z: number, r: number) => {
    minX = Math.min(minX, x - r);
    maxX = Math.max(maxX, x + r);
    minZ = Math.min(minZ, z - r);
    maxZ = Math.max(maxZ, z + r);
  };
  for (const pose of [...places.values(), ...empties.values()]) if (!pose.held) grow(pose.x, pose.z, reach);
  for (const seat of seats) grow(seat.labelX, seat.labelZ, 0.25);
  grow(0, 0, reach);

  return { places, empties, seats, drawHeight, discardHeight, bounds: { minX, maxX, minZ, maxZ } };
}

/**
 * Where the card being decided on is: up in the viewer's own hand when it is
 * theirs, or held up at the drawer's seat, back towards the table, when not.
 */
function heldPose(view: LayoutView, radius: number): Pose | null {
  const mine = view.drawn?.isYours === true || view.heldCard?.isYours === true;
  if (mine) return { x: 0, y: 1, z: radius, yaw: 0, pitch: 0, held: true };
  const by = view.drawn?.by ?? (view.heldCard ? view.turnPlayerId : null);
  if (!by) return null;
  const opponents = view.players.filter((p) => p.id !== view.youId);
  const i = opponents.findIndex((p) => p.id === by);
  if (i < 0) return null;
  const spread = spreadFor(opponents.length);
  const theta = opponents.length > 1 ? -spread / 2 + (i * spread) / (opponents.length - 1) : 0;
  // Pulled in towards the piles and lifted well clear of their row, face to
  // its owner, leaning back so its back is turned up towards everyone else.
  const r = radius - CARD_H * 1.3;
  return { x: r * Math.sin(theta), y: CARD_H * 0.6, z: -r * Math.cos(theta), yaw: Math.PI - theta, pitch: 0.95 };
}
