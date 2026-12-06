import * as THREE from 'three';
import type { PublicCard } from '@/generated/PublicCard';
import { cardFile } from '@/lib/cards';

/**
 * Card art for the 3D table, drawn to match the 2D cards exactly: the same PNG
 * face with the design system's 2px ink rule round it, and the same CSS back
 * (ink, a white keyline, a fainter one inside it), scaled to the PNG's 3x.
 */

/** The PNGs are 264 x 384: 3x the widest the 2D table draws a card. */
const PX_W = 264;
const PX_H = 384;
/** 2 CSS px at 3x. */
const RULE = 6;

const cache = new Map<string, THREE.Texture>();

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = PX_W;
  c.height = PX_H;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function finish(c: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function rule(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = '#000';
  ctx.lineWidth = RULE * 2;
  ctx.strokeRect(0, 0, PX_W, PX_H);
}

/** The back every face-down card shows. One texture, shared. */
export function backTexture(): THREE.Texture {
  const hit = cache.get('back');
  if (hit) return hit;
  const [c, ctx] = canvas();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, PX_W, PX_H);
  ctx.strokeStyle = '#fff';
  // `.kb-card__back`: inset 3px, a 2px white border...
  ctx.lineWidth = 6;
  ctx.strokeRect(RULE + 9 + 3, RULE + 9 + 3, PX_W - 2 * (RULE + 12), PX_H - 2 * (RULE + 12));
  // ...and `::after`: inset 3px more, 1px, at half strength.
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 3;
  const inner = RULE + 9 + 6 + 9 + 1.5;
  ctx.strokeRect(inner, inner, PX_W - 2 * inner, PX_H - 2 * inner);
  const tex = finish(c);
  cache.set('back', tex);
  return tex;
}

/**
 * A face. Returned at once and filled in when the PNG arrives, so a card is
 * never missing from the scene while its art loads — it is briefly white.
 */
export function faceTexture(card: PublicCard): THREE.Texture {
  const file = cardFile(card);
  if (!file) return backTexture();
  const hit = cache.get(file);
  if (hit) return hit;
  const [c, ctx] = canvas();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, PX_W, PX_H);
  rule(ctx);
  const tex = finish(c);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    ctx.drawImage(img, 0, 0, PX_W, PX_H);
    rule(ctx);
    tex.needsUpdate = true;
  };
  img.src = `/cards/${file}.png`;
  cache.set(file, tex);
  return tex;
}

/** The outline of a slot whose card has gone: the gap is information. */
export function emptyTexture(): THREE.Texture {
  const hit = cache.get('empty');
  if (hit) return hit;
  const [c, ctx] = canvas();
  ctx.setLineDash([18, 12]);
  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, PX_W - 12, PX_H - 12);
  const tex = finish(c);
  cache.set('empty', tex);
  return tex;
}

/** The ring round a card: yellow for "this is the decision", blue for "chosen". */
export function ringTexture(color: string): THREE.Texture {
  const key = `ring:${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = canvas();
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, PX_W, PX_H);
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, PX_W, PX_H);
  const tex = finish(c);
  cache.set(key, tex);
  return tex;
}
