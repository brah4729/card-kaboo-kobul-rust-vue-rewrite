import * as THREE from 'three';
import type { Projection } from '@/generated/Projection';
import type { PublicCard } from '@/generated/PublicCard';
import { placeKey, planFlights, type Place } from '@/lib/flights';
import {
  CARD_H,
  CARD_T,
  CARD_W,
  DISCARD_X,
  DRAW_X,
  FACE_DOWN,
  type Pose,
  type TableLayout,
} from './layout';
import { backTexture, emptyTexture, faceTexture, ringTexture } from './textures';

/**
 * ============================================================================
 *  THE 3D TABLE — a plain room, the cards on it, and the one in your hand
 * ============================================================================
 *  Driven entirely by `update()`: every call hands over the projection and its
 *  layout, and the scene eases each card towards where the layout says it is.
 *  Moves the 2D table animates (`planFlights`) are flown here too, as a ghost
 *  card on an arc that turns over on the way when the face changes — with the
 *  card at the destination hidden until the ghost lands, exactly as in 2D.
 *
 *  Nothing in here decides anything. A card's face comes from the projection
 *  (or an open peek notice); a face-down card has no face to draw, and its
 *  front shows the back too, so no rotation can ever show what is under it.
 *
 *  Controls are not drawn here: `Table3D.vue` lays real <button>s over the
 *  cards using `rectOf`, so focus, keyboard and screen readers work as in 2D.
 * ============================================================================
 */

const INK = '#000000';
const HIGHLIGHT = '#fef08a';
const PRIMARY = '#0055ff';
const PAPER_EDGE = '#d4d4d8';

const FLIGHT_MS = 520;
const DEAL_MS = 380;
const DEAL_STAGGER_MS = 45;
const LANDED_MS = 1200;

export interface SceneUpdate {
  view: Projection;
  layout: TableLayout;
  /** Cards the current decision is about: a pulsing yellow ring. */
  live: Set<string>;
  /** Cards that may be picked right now: these lift under a mouse. */
  pickable: Set<string>;
  selected: string | null;
  /** Open peek notices, by slot: that card is held up showing its face. */
  peeks: Map<string, PublicCard>;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const box = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_T);
const ringGeo = new THREE.PlaneGeometry(CARD_W + 0.12, CARD_H + 0.12);
const flat = new THREE.PlaneGeometry(CARD_W, CARD_H);
const edgeMat = new THREE.MeshBasicMaterial({ color: INK });

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** One card on the table. */
class Card3D {
  readonly group = new THREE.Group();
  readonly front: THREE.MeshBasicMaterial;
  readonly back: THREE.MeshBasicMaterial;
  readonly ringMat = new THREE.MeshBasicMaterial({
    map: ringTexture(HIGHLIGHT),
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  readonly ring: THREE.Mesh;
  readonly pos = new THREE.Vector3();
  readonly quat = new THREE.Quaternion();
  readonly targetPos = new THREE.Vector3();
  readonly targetQuat = new THREE.Quaternion();
  landedUntil = 0;
  placed = false;

  constructor(parent: THREE.Object3D) {
    this.front = new THREE.MeshBasicMaterial({ map: backTexture() });
    this.back = new THREE.MeshBasicMaterial({ map: backTexture() });
    // BoxGeometry's faces: +x, -x, +y, -y, +z (the face), -z (the back).
    const body = new THREE.Mesh(box, [edgeMat, edgeMat, edgeMat, edgeMat, this.front, this.back]);
    body.castShadow = true;
    this.ring = new THREE.Mesh(ringGeo, this.ringMat);
    this.ring.visible = false;
    this.group.add(body, this.ring);
    parent.add(this.group);
  }

  setFace(card: PublicCard | null): void {
    const map = card ? faceTexture(card) : backTexture();
    if (this.front.map !== map) this.front.map = map;
  }

  snap(): void {
    this.pos.copy(this.targetPos);
    this.quat.copy(this.targetQuat);
    this.apply();
  }

  ease(k: number): void {
    this.pos.lerp(this.targetPos, k);
    this.quat.slerp(this.targetQuat, k);
    this.apply();
  }

  apply(): void {
    this.group.position.copy(this.pos);
    this.group.quaternion.copy(this.quat);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.front.dispose();
    this.back.dispose();
    this.ringMat.dispose();
  }
}

interface Flight {
  card: Card3D;
  fromPos: THREE.Vector3;
  fromQuat: THREE.Quaternion;
  /** Re-read every frame: a card flying into your hand chases the camera. */
  to: () => { pos: THREE.Vector3; quat: THREE.Quaternion } | null;
  start: number;
  duration: number;
  lift: number;
  dest: string;
  /** Ring the card when it lands. Not for a deal, where every card would. */
  mark: boolean;
}

export class TableScene {
  onFrame: (() => void) | null = null;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  private readonly light = new THREE.DirectionalLight(0xffffff, 1);
  private readonly cards = new Map<string, Card3D>();
  private readonly empties = new Map<string, THREE.Mesh>();
  private readonly flights = new Set<Flight>();
  /** Destinations a ghost is still flying to: hidden until it lands. */
  private readonly landing = new Map<string, number>();
  private readonly drawStack: THREE.Mesh;
  private readonly discardStack: THREE.Mesh;
  private readonly shade = new THREE.ShadowMaterial({ opacity: 0.16 });
  private readonly emptyMat = new THREE.MeshBasicMaterial({ map: emptyTexture(), transparent: true, depthWrite: false });
  private readonly observer: ResizeObserver;
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  private camPos = new THREE.Vector3(0, 6, 6);
  private camLook = new THREE.Vector3();
  private camTargetPos = new THREE.Vector3(0, 6, 6);
  private camTargetLook = new THREE.Vector3();
  private cameraPlaced = false;

  private last: SceneUpdate | null = null;
  private hover: string | null = null;
  private width = 1;
  private height = 1;
  private clock = performance.now();
  private readonly helper = new THREE.Object3D();

  constructor(
    canvas: HTMLCanvasElement,
    private readonly container: HTMLElement,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xffffff, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.background = new THREE.Color(0xffffff);

    // The one light exists to cast the shadow. Card faces are unlit (MeshBasic),
    // so the art keeps its exact colours; the shadow is what gives the depth —
    // falling down and to the right, like the 2D design's hard offset shadow.
    this.light.position.set(-3, 10, 4);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.bias = -0.0004;
    this.scene.add(this.light, this.light.target);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), this.shade);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    this.drawStack = this.stack(backTexture());
    this.discardStack = this.stack(null);
    this.drawStack.position.x = DRAW_X;
    this.discardStack.position.x = DISCARD_X;

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** A pile: a block of paper edges, its top the back (draw) or plain (discard, under its top card). */
  private stack(top: THREE.Texture | null): THREE.Mesh {
    const side = new THREE.MeshBasicMaterial({ color: PAPER_EDGE });
    const lid = top ? new THREE.MeshBasicMaterial({ map: top }) : new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, 1, CARD_H), [side, side, lid, side, side, side]);
    mesh.castShadow = true;
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }

  update(next: SceneUpdate): void {
    const prev = this.last;
    this.last = next;
    const { view, layout } = next;

    // Piles.
    this.sizeStack(this.drawStack, layout.drawHeight);
    this.sizeStack(this.discardStack, layout.discardHeight);

    // Cards: one per place that holds a card, except the draw pile, whose top
    // card is the pile itself.
    const keep = new Set<string>();
    for (const [key, pose] of layout.places) {
      if (key === 'draw') continue;
      keep.add(key);
      let card = this.cards.get(key);
      if (!card) {
        card = new Card3D(this.scene);
        this.cards.set(key, card);
      }
      const peek = next.peeks.get(key);
      card.setFace(peek ?? this.faceAt(view, key));
      this.target(card, key, pose, next);
      if (!card.placed) {
        card.snap();
        card.placed = true;
      }
    }
    for (const [key, card] of this.cards) {
      if (!keep.has(key)) {
        card.dispose();
        this.cards.delete(key);
      }
    }

    // The open spot of a tap, if there is one.
    for (const [key, mesh] of this.empties) {
      if (!layout.empties.has(key)) {
        mesh.removeFromParent();
        this.empties.delete(key);
      }
    }
    for (const [key, pose] of layout.empties) {
      let mesh = this.empties.get(key);
      if (!mesh) {
        mesh = new THREE.Mesh(flat, this.emptyMat);
        this.empties.set(key, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(pose.x, pose.y, pose.z);
      mesh.quaternion.copy(this.quatOf(pose));
    }

    this.fitCamera(layout);
    if (prev) this.planMoves(prev, next);
  }

  /** The room's colour, and how dark a shadow has to be to show on it. The cards never change. */
  setRoom(background: string, dark: boolean): void {
    this.scene.background = new THREE.Color(background);
    this.shade.opacity = dark ? 0.45 : 0.16;
  }

  setHover(key: string | null): void {
    // Read by `target()` on the next frame.
    this.hover = key;
  }

  /** The screen box of a card, in px relative to the container. Null when it is not on screen. */
  rectOf(key: string): Rect | null {
    const card = this.cards.get(key);
    if (!card || !card.group.visible) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const v = new THREE.Vector3();
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      v.set((x * CARD_W) / 2, (y * CARD_H) / 2, 0).applyMatrix4(card.group.matrixWorld).project(this.camera);
      const sx = ((v.x + 1) / 2) * this.width;
      const sy = ((1 - v.y) / 2) * this.height;
      minX = Math.min(minX, sx);
      maxX = Math.max(maxX, sx);
      minY = Math.min(minY, sy);
      maxY = Math.max(maxY, sy);
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  /** Where a point on the table lands on screen, in container px. */
  pointOf(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    for (const f of this.flights) f.card.dispose();
    this.flights.clear();
    for (const card of this.cards.values()) card.dispose();
    this.cards.clear();
    this.emptyMat.dispose();
    this.shade.dispose();
    this.renderer.dispose();
  }

  // --------------------------------------------------------------------------

  private faceAt(view: Projection, key: string): PublicCard | null {
    if (key === 'discard') return view.discardTop;
    if (key === 'drawn') return view.drawn?.card ?? view.heldCard?.card ?? null;
    const [, playerId, slot] = key.split(':');
    const player = view.players.find((p) => p.id === playerId);
    return player?.hand[Number(slot)]?.face ?? null;
  }

  private sizeStack(mesh: THREE.Mesh, height: number): void {
    mesh.visible = height > 0;
    mesh.scale.y = Math.max(height, 0.0001);
    mesh.position.y = height / 2;
  }

  private quatOf(pose: Pose): THREE.Quaternion {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.pitch, pose.yaw, 0, 'YXZ'));
  }

  /** Where a pose is in the world right now. A held card is placed relative to the camera. */
  private worldPose(pose: Pose): { pos: THREE.Vector3; quat: THREE.Quaternion } {
    if (!pose.held) return { pos: new THREE.Vector3(pose.x, pose.y, pose.z), quat: this.quatOf(pose) };
    // In front of the camera, low and to the right, turned a little the way a
    // hand holds a card — clear of your own row, which the picks are made on.
    // Far enough away that it fills at most ~40% of the height and ~30% of the
    // width, whichever is tighter: big on a phone, not a wall on a desktop.
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const aspect = this.camera.aspect;
    const depth = Math.max(CARD_H / (0.8 * tan), CARD_W / (0.6 * tan * aspect));
    const halfH = depth * tan;
    const halfW = halfH * aspect;
    const local = new THREE.Vector3(halfW - CARD_W * 0.75, -halfH * 0.3, -depth);
    const pos = local.applyQuaternion(this.camera.quaternion).add(this.camera.position);
    const quat = this.camera.quaternion
      .clone()
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, 0.1, -0.1)));
    return { pos, quat };
  }

  /** A card held up at its slot, face towards the viewer: an open peek. */
  private peekPose(pose: Pose): { pos: THREE.Vector3; quat: THREE.Quaternion } {
    // Up and in towards the piles rather than out at the camera: on a phone the
    // viewer's own row is at the bottom edge, and a card pulled forward from
    // there leaves the screen.
    const pos = new THREE.Vector3(pose.x * 0.92, pose.y + 0.5, pose.z * 0.85);
    this.helper.position.copy(pos);
    this.helper.up.set(0, 1, 0);
    this.helper.lookAt(this.camera.position);
    return { pos, quat: this.helper.quaternion.clone() };
  }

  private target(card: Card3D, key: string, pose: Pose, u: SceneUpdate): void {
    const peeking = u.peeks.has(key);
    const at = peeking ? this.peekPose(pose) : this.worldPose(pose);
    card.targetPos.copy(at.pos);
    card.targetQuat.copy(at.quat);
    if (!peeking && !pose.held) {
      if (u.selected === key) card.targetPos.y += 0.14;
      else if (this.hover === key && u.pickable.has(key)) card.targetPos.y += 0.08;
    }
  }

  private placeOf(layout: TableLayout, place: Place): Pose | null {
    const key = placeKey(place);
    const pose = layout.places.get(key) ?? layout.empties.get(key);
    if (pose) return pose;
    // An emptied pile still has a spot on the table.
    if (place.zone === 'draw') return { x: DRAW_X, y: layout.drawHeight + CARD_T / 2, z: 0, yaw: 0, pitch: FACE_DOWN };
    if (place.zone === 'discard') return { x: DISCARD_X, y: layout.discardHeight + CARD_T / 2, z: 0, yaw: 0, pitch: FACE_DOWN };
    return null;
  }

  private planMoves(prev: SceneUpdate, next: SceneUpdate): void {
    if (document.visibilityState !== 'visible') return;
    const now = performance.now();

    // A new round is a fresh deal: every card comes off the pile in turn.
    if (prev.view.round !== next.view.round) {
      const from = this.placeOf(prev.layout, { zone: 'draw' }) ?? this.placeOf(next.layout, { zone: 'draw' });
      if (!from || this.reduced.matches) return;
      let i = 0;
      const hands = Math.max(...next.view.players.map((p) => p.hand.length));
      for (let slot = 0; slot < hands; slot++) {
        for (const p of next.view.players) {
          if (!p.hand[slot]?.occupied) continue;
          const dest = placeKey({ zone: 'slot', playerId: p.id, slot });
          this.fly(null, from, dest, now + i * DEAL_STAGGER_MS, DEAL_MS, 0.35);
          i++;
        }
      }
      return;
    }

    for (const move of planFlights(prev.view, next.view)) {
      const from = this.placeOf(prev.layout, move.from);
      const dest = placeKey(move.to);
      if (!from || !next.layout.places.has(dest)) continue;
      if (this.reduced.matches) {
        const card = this.cards.get(dest);
        if (card && dest !== 'drawn') card.landedUntil = now + LANDED_MS;
        continue;
      }
      // The ghost carries whichever face is public at either end; with neither,
      // it is a back on both sides and the flight shows nothing new.
      this.fly(move.endFace ?? move.startFace, from, dest, now, FLIGHT_MS, null);
    }
  }

  private fly(face: PublicCard | null, from: Pose, dest: string, start: number, duration: number, lift: number | null): void {
    const card = new Card3D(this.scene);
    card.setFace(face);
    const origin = this.worldPose(from);
    card.pos.copy(origin.pos);
    card.quat.copy(origin.quat);
    card.apply();
    card.group.visible = false;
    const to = () => {
      const target = this.cards.get(dest);
      return target ? { pos: target.targetPos, quat: target.targetQuat } : null;
    };
    const end = to();
    const distance = end ? origin.pos.distanceTo(end.pos) : 1;
    this.flights.add({
      card,
      fromPos: origin.pos,
      fromQuat: origin.quat,
      to,
      start,
      duration,
      lift: lift ?? 0.25 + distance * 0.18,
      dest,
      mark: lift === null && dest !== 'drawn',
    });
    this.landing.set(dest, (this.landing.get(dest) ?? 0) + 1);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (w === 0 || h === 0) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.last) this.fitCamera(this.last.layout);
  }

  /**
   * Back the camera off until the whole table fits, looking down at it from the
   * viewer's side. Steeper on a tall phone screen, where depth is what is short.
   */
  private fitCamera(layout: TableLayout): void {
    const { minX, maxX, minZ, maxZ } = layout.bounds;
    const aspect = this.camera.aspect;
    const elevation = aspect < 0.8 ? 1.1 : 0.92;
    const dir = new THREE.Vector3(0, Math.sin(elevation), Math.cos(elevation));
    const look = new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2 + 0.25);
    const corners = [minX, maxX].flatMap((x) => [minZ, maxZ].flatMap((z) => [0, 0.4].map((y) => new THREE.Vector3(x, y, z))));

    const probe = this.camera.clone();
    const fits = (d: number): boolean => {
      probe.position.copy(look).addScaledVector(dir, d);
      probe.lookAt(look);
      probe.updateMatrixWorld();
      probe.updateProjectionMatrix();
      return corners.every((c) => {
        const p = c.clone().project(probe);
        return Math.abs(p.x) <= 0.94 && p.y <= 0.9 && p.y >= -0.96 && p.z < 1;
      });
    };
    let lo = 1;
    let hi = 80;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    this.camTargetPos.copy(look).addScaledVector(dir, hi);
    this.camTargetLook.copy(look);
    if (!this.cameraPlaced) {
      this.camPos.copy(this.camTargetPos);
      this.camLook.copy(this.camTargetLook);
      this.cameraPlaced = true;
    }

    // The shadow's camera has to cover the table, however big it has grown.
    const reach = Math.max(maxX - minX, maxZ - minZ) / 2 + 2;
    const shadow = this.light.shadow.camera;
    shadow.left = -reach;
    shadow.right = reach;
    shadow.top = reach;
    shadow.bottom = -reach;
    shadow.updateProjectionMatrix();
    this.light.position.set(look.x - 3, 10, look.z + 4);
    this.light.target.position.copy(look);
  }

  private frame(): void {
    const now = performance.now();
    const dt = Math.min((now - this.clock) / 1000, 0.1);
    this.clock = now;
    const k = 1 - Math.exp(-dt * 12);

    this.camPos.lerp(this.camTargetPos, k);
    this.camLook.lerp(this.camTargetLook, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.updateMatrixWorld();

    const u = this.last;
    for (const [key, card] of this.cards) {
      // A held card follows the camera, so its target moves every frame.
      const pose = u?.layout.places.get(key);
      if (u && pose) this.target(card, key, pose, u);
      card.ease(k);
      card.group.visible = !this.landing.has(key);
      this.ring(card, key, now);
    }

    for (const f of this.flights) {
      if (now < f.start) continue;
      f.card.group.visible = true;
      const to = f.to();
      const t = Math.min((now - f.start) / f.duration, 1);
      const e = easeInOut(t);
      if (to) {
        f.card.pos.lerpVectors(f.fromPos, to.pos, e);
        f.card.pos.y += Math.sin(Math.PI * e) * f.lift;
        f.card.quat.slerpQuaternions(f.fromQuat, to.quat, e);
        f.card.apply();
      }
      if (t >= 1 || !to) {
        f.card.dispose();
        this.flights.delete(f);
        const left = (this.landing.get(f.dest) ?? 1) - 1;
        if (left > 0) this.landing.set(f.dest, left);
        else this.landing.delete(f.dest);
        const landed = this.cards.get(f.dest);
        if (landed && left === 0 && f.mark) landed.landedUntil = now + LANDED_MS;
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.onFrame?.();
  }

  /** The ring: chosen (blue), the decision (pulsing yellow), or just landed (blue, fading). */
  private ring(card: Card3D, key: string, now: number): void {
    const u = this.last;
    const selected = u?.selected === key;
    const live = !selected && (u?.live.has(key) ?? false);
    const landed = card.landedUntil > now;
    card.ring.visible = selected || live || landed;
    if (!card.ring.visible) return;
    if (selected || landed) {
      card.ringMat.map = ringTexture(PRIMARY);
      card.ringMat.opacity = selected ? 1 : Math.min(1, ((card.landedUntil - now) / LANDED_MS) * 1.8);
      card.ring.scale.setScalar(1);
    } else {
      card.ringMat.map = ringTexture(HIGHLIGHT);
      card.ringMat.opacity = 1;
      const pulse = this.reduced.matches ? 0 : (Math.sin(now / 255) + 1) / 2;
      card.ring.scale.set(1 + pulse * 0.08, 1 + pulse * 0.06, 1);
    }
  }
}
