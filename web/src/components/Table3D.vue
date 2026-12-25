<script setup lang="ts">
/**
 * THE 3D TABLE — the centre of the game screen, drawn with Three.js.
 *
 * The scene draws; this component owns the controls. Every card that can be
 * picked gets a real, transparent <button> laid exactly over it each frame, so
 * focus, keyboard and screen readers behave as on the 2D table, and every card
 * that cannot be picked gets the same `role="img"` label the 2D card has.
 * Hit targets are never smaller than 44px, however far away a hand is drawn.
 *
 * Reads only the projection and this player's own open peek notices — the
 * same inputs as the 2D table, so it cannot show anything that one cannot.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import type { CardRef } from '@/generated/CardRef';
import type { Projection } from '@/generated/Projection';
import type { PublicCard } from '@/generated/PublicCard';
import { cardName } from '@/lib/cards';
import { placeKey } from '@/lib/flights';
import { CARD_H, DISCARD_X, DRAW_X, layoutTable } from '@/lib/table3d/layout';
import { TableScene } from '@/lib/table3d/scene';
import { dark } from '@/lib/theme';
import type { Peek } from '@/lib/useGame';

const props = defineProps<{
  view: Projection;
  /** Pickable slots per player, exactly as the 2D hands get them. */
  selectable: Map<string, number[]>;
  /** The viewer's own slots to ring: the decision is about them. */
  liveSlots: number[];
  selected: CardRef | null;
  peeks: Peek[];
}>();
const emit = defineEmits<{
  select: [target: CardRef];
  /** WebGL would not start (blocked, or out of contexts): fall back to the flat table. */
  unavailable: [];
}>();

const host = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
let scene: TableScene | null = null;

const layout = computed(() => layoutTable(props.view));

interface Spot {
  key: string;
  label: string;
  target: CardRef | null;
}

/** Every card on the table that needs a label, and the ones that are buttons. */
const spots = computed<Spot[]>(() => {
  const out: Spot[] = [];
  for (const p of props.view.players) {
    const mine = p.id === props.view.youId;
    const owner = mine ? 'your cards' : `${p.name}'s cards`;
    const pickable = props.selectable.get(p.id) ?? [];
    for (const slot of p.hand) {
      if (!slot.occupied) continue;
      const key = placeKey({ zone: 'slot', playerId: p.id, slot: slot.index });
      const name = slot.face ? cardName(slot.face) : 'face-down card';
      out.push({
        key,
        label: `${owner} slot ${slot.index + 1}: ${name}`,
        target: pickable.includes(slot.index) ? { playerId: p.id, slot: slot.index } : null,
      });
    }
  }
  const v = props.view;
  if (v.discardTop) out.push({ key: 'discard', label: `top of the discard pile: ${cardName(v.discardTop)}`, target: null });
  const held = v.drawn?.card ?? v.heldCard?.card ?? null;
  if (held && (v.drawn?.isYours || v.heldCard?.isYours)) {
    out.push({ key: 'drawn', label: `the card you drew: ${cardName(held)}`, target: null });
  } else if (v.drawn) {
    out.push({ key: 'drawn', label: 'a card drawn by another player: face-down card', target: null });
  }
  return out;
});

interface Tag {
  key: string;
  text: string;
  x: number;
  y: number;
  z: number;
  dark: boolean;
}

const tags = computed<Tag[]>(() => {
  const v = props.view;
  const out: Tag[] = layout.value.seats.map((s) => {
    const p = v.players.find((q) => q.id === s.id);
    return {
      key: `seat:${s.id}`,
      text: s.you ? `${s.name} (you)` : s.name,
      x: s.labelX,
      y: 0,
      z: s.labelZ,
      dark: p?.isTurn === true,
    };
  });
  const below = CARD_H / 2 + 0.22;
  out.push({ key: 'pile:draw', text: `Draw ${v.drawPileCount}`, x: DRAW_X, y: 0, z: below, dark: false });
  out.push({ key: 'pile:discard', text: `Discard ${v.discardCount}`, x: DISCARD_X, y: 0, z: below, dark: false });
  return out;
});

const els = new Map<string, HTMLElement>();
const register = (key: string) => (el: unknown) => {
  if (el instanceof HTMLElement) els.set(key, el);
  else els.delete(key);
};

const MIN_HIT = 44;

/** Runs after every rendered frame: keeps each overlay on the card it labels. */
function place(): void {
  if (!scene) return;
  for (const spot of spots.value) {
    const el = els.get(spot.key);
    if (!el) continue;
    const r = scene.rectOf(spot.key);
    if (!r) {
      el.style.visibility = 'hidden';
      continue;
    }
    const w = Math.max(r.w, MIN_HIT);
    const h = Math.max(r.h, MIN_HIT);
    el.style.visibility = '';
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    el.style.transform = `translate(${r.x - (w - r.w) / 2}px, ${r.y - (h - r.h) / 2}px)`;
  }
  for (const tag of tags.value) {
    const el = els.get(tag.key);
    if (!el) continue;
    const at = scene.pointOf(tag.x, tag.y, tag.z);
    el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
  }
}

/** Open notices that name a slot: that card is held up, face out, while it is open. */
const peekFaces = computed(() => {
  const map = new Map<string, PublicCard>();
  for (const p of props.peeks) {
    if (p.at) map.set(placeKey({ zone: 'slot', playerId: p.at.playerId, slot: p.at.slot }), p.card);
  }
  return map;
});

function push(): void {
  if (!scene) return;
  const you = props.view.youId;
  const pickable = new Set<string>();
  for (const [playerId, slots] of props.selectable) {
    for (const slot of slots) pickable.add(placeKey({ zone: 'slot', playerId, slot }));
  }
  scene.update({
    view: props.view,
    layout: layout.value,
    live: new Set(props.liveSlots.map((slot) => placeKey({ zone: 'slot', playerId: you, slot }))),
    pickable,
    selected: props.selected ? placeKey({ zone: 'slot', ...props.selected }) : null,
    peeks: peekFaces.value,
  });
}

const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
const hover = (key: string | null) => {
  if (fine.matches) scene?.setHover(key);
};

/**
 * As tall as the part of the board that is on screen, from where the table
 * starts. The board scrolls (the log is below), so without this a phone shows
 * the top of the table and the viewer's own row ends up under the dock — the
 * dock that grows whenever a notice opens. The camera refits to whatever this
 * leaves it.
 */
let fitter: ResizeObserver | null = null;
function fitHeight(): void {
  const el = host.value;
  const board = el?.parentElement;
  if (!el || !board) return;
  const top = el.getBoundingClientRect().top - board.getBoundingClientRect().top + board.scrollTop;
  const style = getComputedStyle(board);
  const room = board.clientHeight - top - parseFloat(style.paddingBottom || '0');
  el.style.height = `${Math.max(room, 288)}px`;
}

/** The room is the page's own background, so the canvas has no visible edge. */
function paintRoom(): void {
  const page = getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim();
  scene?.setRoom(page, dark.value);
}
watch(dark, paintRoom);

onMounted(() => {
  if (!canvas.value || !host.value) return;
  if (host.value.parentElement) {
    fitter = new ResizeObserver(fitHeight);
    fitter.observe(host.value.parentElement);
    fitHeight();
  }
  try {
    scene = new TableScene(canvas.value, host.value);
  } catch {
    emit('unavailable');
    return;
  }
  scene.onFrame = place;
  paintRoom();
  push();
});

watch(() => [props.view, props.selectable, props.liveSlots, props.selected, peekFaces.value], push);

onUnmounted(() => {
  fitter?.disconnect();
  scene?.dispose();
  scene = null;
});
</script>

<template>
  <section ref="host" class="kb-3d" aria-label="Table">
    <canvas ref="canvas" class="kb-3d__canvas" aria-hidden="true" />
    <div class="kb-3d__overlay">
      <span
        v-for="tag in tags"
        :key="tag.key"
        :ref="register(tag.key)"
        :class="['kb-chip', 'kb-3d__tag', { 'kb-chip--dark': tag.dark }]"
        aria-hidden="true"
        >{{ tag.text }}</span
      >
      <template v-for="spot in spots" :key="spot.key">
        <button
          v-if="spot.target"
          :ref="register(spot.key)"
          type="button"
          class="kb-3d__hit"
          :aria-label="spot.label"
          :aria-pressed="selected?.playerId === spot.target.playerId && selected.slot === spot.target.slot"
          @click="emit('select', spot.target)"
          @pointerenter="hover(spot.key)"
          @pointerleave="hover(null)"
        />
        <div v-else :ref="register(spot.key)" class="kb-3d__spot" role="img" :aria-label="spot.label" />
      </template>
    </div>
  </section>
</template>
