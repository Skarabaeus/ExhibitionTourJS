import * as THREE from 'three';
import type { Room } from '../data/schema';
import type { ArtworkObject } from './Artwork';
import type { WallPlacement } from './Room';

export interface LightingOptions {
  /** Max number of spotlights that cast shadows (each costs a shadow map render). */
  maxShadowCasters: number;
  spotIntensity: number;
}

export const DEFAULT_LIGHTING: LightingOptions = {
  maxShadowCasters: 12,
  spotIntensity: 28,
};

export function buildAmbient(room: Room): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ambient-lights';
  const hemi = new THREE.HemisphereLight('#fffaf0', '#8a7560', 1.1);
  hemi.position.set(0, room.height, 0);
  group.add(hemi);

  // Soft wash from the ceiling so the walls aren't flat between spotlights.
  const cols = Math.max(1, Math.round(room.width / 5));
  const rows = Math.max(1, Math.round(room.depth / 5));
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const p = new THREE.PointLight('#fff4e5', 6, 0, 2);
      p.position.set(((i + 0.5) / cols - 0.5) * room.width, room.height - 0.3, ((j + 0.5) / rows - 0.5) * room.depth);
      group.add(p);
    }
  }
  return group;
}

/** A ceiling spotlight aimed at the artwork, placed like a gallery track light. */
export function buildSpotlight(
  art: ArtworkObject,
  placement: WallPlacement,
  room: Room,
  castShadow: boolean,
  intensity: number,
): THREE.SpotLight {
  const target = placement.position.clone().addScaledVector(placement.normal, art.depth);
  const distFromWall = Math.min(1.6, Math.max(0.9, room.height * 0.4));
  const lightPos = placement.position
    .clone()
    .addScaledVector(placement.normal, distFromWall)
    .setY(room.height - 0.15);

  const dist = lightPos.distanceTo(target);
  const radius = Math.hypot(art.outerW, art.outerH) / 2;
  const spot = new THREE.SpotLight('#fff1dc', intensity, 0, Math.atan((radius * 1.35) / dist), 0.55, 2);
  spot.position.copy(lightPos);
  spot.target.position.copy(target);
  spot.castShadow = castShadow;
  if (castShadow) {
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0002;
    spot.shadow.normalBias = 0.01;
    spot.shadow.radius = 4;
    spot.shadow.camera.near = 0.3;
    spot.shadow.camera.far = dist + 1;
  }
  spot.name = `spot-${art.data.id}`;
  return spot;
}
