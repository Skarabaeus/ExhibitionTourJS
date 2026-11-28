import * as THREE from 'three';
import type { Frame } from '../data/schema';
import { FRAME_MATERIALS, PROFILES, type ProfilePoint } from './presets';

/**
 * Directions for the four sides. `along` × `out` = +Z for every side, which
 * keeps the triangle winding (and therefore the normals) facing outward.
 */
const SIDES = [
  { along: new THREE.Vector2(1, 0), out: new THREE.Vector2(0, 1), horizontal: true }, // top
  { along: new THREE.Vector2(0, -1), out: new THREE.Vector2(1, 0), horizontal: false }, // right
  { along: new THREE.Vector2(-1, 0), out: new THREE.Vector2(0, -1), horizontal: true }, // bottom
  { along: new THREE.Vector2(0, 1), out: new THREE.Vector2(-1, 0), horizontal: false }, // left
];

export interface SweepOptions {
  /** Half-width / half-height of the inner opening. */
  halfW: number;
  halfH: number;
  /** Profile points in meters (d outward from the opening, z toward the viewer). */
  profile: { d: number; z: number }[];
  uvScaleLength?: number;
  uvScaleProfile?: number;
}

/**
 * Sweeps a cross-section around a rectangle. Each side is its own piece with
 * mitred corners: a profile point at distance d from the opening spans
 * ±(half + d) along the side, so neighbouring pieces meet on the 45° diagonal.
 * Grain/UV runs along each piece, like a real frame.
 */
export function sweepRectangle({ halfW, halfH, profile, uvScaleLength = 1, uvScaleProfile = 1 }: SweepOptions): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Cumulative length along the profile for the V coordinate.
  const vAcc = [0];
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1], b = profile[i];
    vAcc.push(vAcc[i - 1] + Math.hypot(b.d - a.d, b.z - a.z));
  }

  SIDES.forEach((side, sideIndex) => {
    const halfAlong = side.horizontal ? halfW : halfH;
    const halfOut = side.horizontal ? halfH : halfW;
    const base = positions.length / 3;
    const uOffset = sideIndex * 0.37; // different grain on each piece

    for (let i = 0; i < profile.length; i++) {
      const { d, z } = profile[i];
      const reach = halfAlong + d;
      const ox = side.out.x * (halfOut + d);
      const oy = side.out.y * (halfOut + d);
      for (const t of [-1, 1]) {
        positions.push(ox + side.along.x * reach * t, oy + side.along.y * reach * t, z);
        uvs.push(uOffset + (reach * t) / uvScaleLength, vAcc[i] / uvScaleProfile);
      }
    }

    for (let i = 0; i < profile.length - 1; i++) {
      const s0 = base + i * 2, e0 = s0 + 1, s1 = s0 + 2, e1 = s0 + 3;
      indices.push(s0, e0, e1, s0, e1, s1);
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  // Hard edges are duplicated points → a zero-area quad between them, so
  // area-weighted normals stay crisp there and smooth along curves.
  geo.computeVertexNormals();
  return geo;
}

function expandProfile(points: ProfilePoint[], width: number, depth: number) {
  const out: { d: number; z: number }[] = [];
  for (const p of points) {
    const pt = { d: p.d * width, z: p.z * depth };
    out.push(pt);
    if (p.hard) out.push({ ...pt });
  }
  return out;
}

/**
 * Builds a frame mesh around an opening of `openingW` × `openingH` meters.
 * The back of the frame sits at z = 0.
 */
export function buildFrame(frame: Frame, openingW: number, openingH: number): THREE.Mesh {
  if (frame.preset === 'none') throw new Error('buildFrame called with preset "none"');
  const spec = FRAME_MATERIALS[frame.preset];
  const geo = sweepRectangle({
    halfW: openingW / 2,
    halfH: openingH / 2,
    profile: expandProfile(PROFILES[frame.profile], frame.width, frame.depth),
    uvScaleLength: spec.uvScaleLength,
    uvScaleProfile: spec.uvScaleProfile,
  });
  const mesh = new THREE.Mesh(geo, spec.create());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'frame';
  return mesh;
}
