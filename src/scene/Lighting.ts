import * as THREE from 'three';
import type { Room } from '../data/schema';
import type { ArtworkObject } from './Artwork';
import type { RoomShape, WallPlacement } from './Room';

export interface LightingOptions {
  /** Max number of spotlights that cast shadows (each costs a shadow map render). */
  maxShadowCasters: number;
  spotIntensity: number;
}

export const DEFAULT_LIGHTING: LightingOptions = {
  maxShadowCasters: 12,
  spotIntensity: 28,
};

export function buildAmbient(room: Room, shape: RoomShape): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ambient-lights';
  const hemi = new THREE.HemisphereLight('#fffaf0', '#8a7560', 1.1);
  hemi.position.set(0, room.height, 0);
  group.add(hemi);

  // Soft wash from the ceiling so the walls aren't flat between spotlights.
  for (const [x, z] of shape.ambientLightPositions()) {
    const p = new THREE.PointLight('#fff4e5', 6, 0, 2);
    p.position.set(x, room.height - 0.3, z);
    group.add(p);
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

const LUMA = new THREE.Vector3(0.2126, 0.7152, 0.0722);
const lum = (c: THREE.Color, k: number) => (c.r * LUMA.x + c.g * LUMA.y + c.b * LUMA.z) * k;

/**
 * Luminance of the diffuse light a white matte surface at `point` facing
 * `normal` reflects, following three's shader math (shadows aside).
 */
function diffuseLightAt(root: THREE.Object3D, point: THREE.Vector3, normal: THREE.Vector3): number {
  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const aim = new THREE.Vector3();
  let sum = 0;
  root.traverse((o) => {
    if (!o.visible) return;
    if (o instanceof THREE.HemisphereLight) {
      o.getWorldPosition(dir).normalize();
      const w = 0.5 * normal.dot(dir) + 0.5;
      sum += lum(o.groundColor.clone().lerp(o.color, w), o.intensity);
    } else if (o instanceof THREE.PointLight || o instanceof THREE.SpotLight) {
      o.getWorldPosition(pos);
      dir.subVectors(pos, point);
      const d = dir.length();
      dir.divideScalar(d);
      let k = o.intensity * Math.max(normal.dot(dir), 0) / Math.max(Math.pow(d, o.decay), 0.01);
      if (o.distance > 0) k *= Math.pow(THREE.MathUtils.clamp(1 - Math.pow(d / o.distance, 4), 0, 1), 2);
      if (o instanceof THREE.SpotLight) {
        aim.subVectors(pos, o.target.getWorldPosition(aim)).normalize();
        const cone = Math.cos(o.angle);
        const penumbra = Math.cos(o.angle * (1 - o.penumbra));
        k *= THREE.MathUtils.smoothstep(dir.dot(aim), cone, penumbra);
      }
      sum += lum(o.color, k);
    }
  });
  return sum / Math.PI;
}

/** Scales the picture's lighting so the light at its center shows the image's true colors. */
export function normalizePictureLight(art: ArtworkObject, root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const center = art.picture.getWorldPosition(new THREE.Vector3());
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(art.picture.getWorldQuaternion(new THREE.Quaternion()));
  const light = diffuseLightAt(root, center, normal);
  (art.picture.material as THREE.Material).userData.lightNorm.value = light > 0 ? 1 / light : 1;
}
