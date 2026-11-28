import * as THREE from 'three';
import type { FramePresetId, FrameProfileId } from '../data/schema';
import { createWoodTextures } from '../textures/procedural';

/**
 * A moulding cross-section, normalized to 0..1.
 *  d = distance from the sight edge (inner opening) outward, as a fraction of frame width
 *  z = height above the wall, as a fraction of frame depth
 * Points run from the inner back edge, over the face, to the outer back edge.
 * A point with `hard: true` is emitted twice so the sweep gets a crisp edge there.
 */
export interface ProfilePoint {
  d: number;
  z: number;
  hard?: boolean;
}

function arc(cx: number, cz: number, rx: number, rz: number, from: number, to: number, steps: number): ProfilePoint[] {
  const out: ProfilePoint[] = [];
  for (let i = 1; i < steps; i++) {
    const a = from + ((to - from) * i) / steps;
    out.push({ d: cx + Math.cos(a) * rx, z: cz + Math.sin(a) * rz });
  }
  return out;
}

export const PROFILES: Record<FrameProfileId, ProfilePoint[]> = {
  /** Modern flat oak strip with a small chamfer at the sight edge. */
  flat: [
    { d: 0, z: 0, hard: true },
    { d: 0, z: 0.85, hard: true },
    { d: 0.08, z: 1, hard: true },
    { d: 0.97, z: 1 },
    ...arc(0.97, 0.94, 0.03, 0.06, Math.PI / 2, 0, 4),
    { d: 1, z: 0.94 },
    { d: 1, z: 0, hard: true },
  ],
  /** Traditional moulding: sight-edge bead, cove, raised top, rounded back. */
  classic: [
    { d: 0, z: 0, hard: true },
    { d: 0, z: 0.55, hard: true },
    ...arc(0.06, 0.55, 0.06, 0.12, Math.PI, Math.PI / 2, 6),
    { d: 0.06, z: 0.67, hard: true },
    { d: 0.14, z: 0.62, hard: true },
    // cove rising to the top
    ...arc(0.14, 1, 0.4, 0.38, -Math.PI / 2, 0, 10),
    { d: 0.54, z: 1, hard: true },
    { d: 0.72, z: 1 },
    ...arc(0.72, 0.72, 0.28, 0.28, Math.PI / 2, 0, 10),
    { d: 1, z: 0.72 },
    { d: 1, z: 0, hard: true },
  ],
  /** Deep box / shadow-gap frame: thin face, tall sides. */
  box: [
    { d: 0, z: 0, hard: true },
    { d: 0, z: 1, hard: true },
    { d: 1, z: 1, hard: true },
    { d: 1, z: 0, hard: true },
  ],
};

export interface FrameMaterialSpec {
  create(): THREE.MeshStandardMaterial;
  /** Meters of moulding length covered by one texture repeat. */
  uvScaleLength: number;
  /** Meters of profile covered by one texture repeat. */
  uvScaleProfile: number;
}

const woodCache = new Map<string, ReturnType<typeof createWoodTextures>>();

function wood(key: string, light: string, dark: string, seed: number, roughness: number): () => THREE.MeshStandardMaterial {
  return () => {
    let tex = woodCache.get(key);
    if (!tex) {
      tex = createWoodTextures(light, dark, seed);
      woodCache.set(key, tex);
    }
    return new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.4,
      roughness,
      metalness: 0,
    });
  };
}

export const FRAME_MATERIALS: Record<Exclude<FramePresetId, 'none'>, FrameMaterialSpec> = {
  oak: {
    create: wood('oak', '#d2a771', '#9a6a3c', 1, 0.62),
    uvScaleLength: 0.7,
    uvScaleProfile: 0.12,
  },
  walnut: {
    create: wood('walnut', '#6e4a2f', '#3a2417', 2, 0.5),
    uvScaleLength: 0.7,
    uvScaleProfile: 0.12,
  },
  black: {
    create: () => new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.45, metalness: 0 }),
    uvScaleLength: 1,
    uvScaleProfile: 1,
  },
  white: {
    create: () => new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.55, metalness: 0 }),
    uvScaleLength: 1,
    uvScaleProfile: 1,
  },
  gold: {
    create: () => new THREE.MeshStandardMaterial({ color: '#c9a04a', roughness: 0.32, metalness: 0.95 }),
    uvScaleLength: 1,
    uvScaleProfile: 1,
  },
};
