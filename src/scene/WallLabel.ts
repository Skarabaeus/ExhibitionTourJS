import * as THREE from 'three';
import type { Artwork, WallLabel } from '../data/schema';

/** Texture resolution: pixels per meter of card. */
const PX_PER_M = 1600;
/** Card thickness (foam board). */
export const LABEL_DEPTH = 0.004;
/** Taller texts are cut off with an ellipsis. */
const MAX_HEIGHT = 0.6;

// Typography in meters. Larger than a real label, so it can be read on a
// screen from the stop's viewing distance.
const PAD = 0.026;
const TITLE = 0.032;
const BODY = 0.022;
const LEADING = 1.32;
const PARA_GAP = 0.008;

const CARD = '#fbfaf8';
const INK = '#111111';
const MUTED = '#4a4844';

export interface WallLabelObject {
  mesh: THREE.Mesh;
  /** Card size in meters. */
  width: number;
  height: number;
}

interface Line {
  text: string;
  font: string;
  color: string;
  size: number;
  /** Extra space above the line (paragraph gap). */
  gapBefore: number;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, font: string, maxWidth: number): string[] {
  ctx.font = font;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A museum wall label: title, artist and year, and an optional short text,
 * printed on a thin card. The mesh's origin is the center of its back face; +Z faces the room.
 */
export function buildWallLabel(art: Artwork, label: WallLabel, fontFamily: string): WallLabelObject {
  const px = (m: number) => Math.round(m * PX_PER_M);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const textWidth = px(label.width - 2 * PAD);
  const fonts = {
    title: `650 ${px(TITLE)}px ${fontFamily}`,
    meta: `400 ${px(BODY)}px ${fontFamily}`,
    body: `450 ${px(BODY)}px ${fontFamily}`,
  };

  const lines: Line[] = [];
  const add = (text: string, font: string, color: string, size: number, gap: number) =>
    wrap(ctx, text, font, textWidth).forEach((t, i) =>
      lines.push({ text: t, font, color, size: px(size), gapBefore: i === 0 ? px(gap) : 0 }),
    );
  add(art.title ?? art.id, fonts.title, INK, TITLE, 0);
  const meta = [art.artist, art.year].filter(Boolean).join(', ');
  if (meta) add(meta, fonts.meta, MUTED, BODY, BODY * 0.25);
  label.text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .forEach((p, i) => add(p, fonts.body, INK, BODY, i === 0 ? PARA_GAP * 1.6 : PARA_GAP));

  // Measure, and cut off what doesn't fit.
  const maxH = px(MAX_HEIGHT - 2 * PAD);
  let height = 0;
  let shown = 0;
  for (const l of lines) {
    const h = l.gapBefore + l.size * LEADING;
    if (height + h > maxH) break;
    height += h;
    shown++;
  }
  if (shown < lines.length && shown > 0) {
    const last = lines[shown - 1];
    ctx.font = last.font;
    let t = last.text;
    while (t && ctx.measureText(`${t}…`).width > textWidth) t = t.slice(0, -1);
    last.text = `${t.trimEnd()}…`;
  }

  canvas.width = px(label.width);
  canvas.height = Math.round(height) + 2 * px(PAD);
  ctx.fillStyle = CARD;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = 'alphabetic';
  let y = px(PAD);
  for (const l of lines.slice(0, shown)) {
    y += l.gapBefore;
    ctx.font = l.font;
    ctx.fillStyle = l.color;
    // Baseline sits about 80% down the line box.
    ctx.fillText(l.text, px(PAD), y + l.size * (LEADING - 1) * 0.5 + l.size * 0.82);
    y += l.size * LEADING;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  const w = label.width;
  const h = canvas.height / PX_PER_M;
  const edge = new THREE.MeshStandardMaterial({ color: CARD, roughness: 0.9 });
  // A little self-light keeps the text readable outside the artwork's spotlight.
  const face = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.9,
    emissive: '#ffffff',
    emissiveMap: texture,
    emissiveIntensity: 0.18,
  });
  const geometry = new THREE.BoxGeometry(w, h, LABEL_DEPTH);
  geometry.translate(0, 0, LABEL_DEPTH / 2);
  // BoxGeometry groups: +x, −x, +y, −y, +z (front), −z.
  const mesh = new THREE.Mesh(geometry, [edge, edge, edge, edge, face, edge]);
  mesh.name = 'wall-label';
  mesh.receiveShadow = true;
  mesh.userData.artworkId = art.id;
  return { mesh, width: w, height: h };
}
