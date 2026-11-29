import * as THREE from 'three';
import type { Artwork } from '../data/schema';
import type { ArtworkObject } from '../scene/Artwork';
import type { RoomObject } from '../scene/Room';

export const EYE_HEIGHT = 1.6;

/** Camera pose expressed as position + yaw/pitch (YXZ order, yaw 0 = looking toward -Z). */
export interface Pose {
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
}

export interface Stop {
  pose: Pose;
  /** null for the entrance overview. */
  artwork: Artwork | null;
}

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _dir = new THREE.Vector3();

export function poseToQuaternion(yaw: number, pitch: number, out = new THREE.Quaternion()) {
  return out.setFromEuler(_euler.set(pitch, yaw, 0, 'YXZ'));
}

export function yawPitchFromCamera(camera: THREE.Camera): { yaw: number; pitch: number } {
  camera.getWorldDirection(_dir);
  return { yaw: Math.atan2(-_dir.x, -_dir.z), pitch: Math.asin(THREE.MathUtils.clamp(_dir.y, -1, 1)) };
}

export function lookAtYawPitch(from: THREE.Vector3, to: THREE.Vector3) {
  const d = _dir.subVectors(to, from);
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) };
}

/** How far to stand so the artwork fills about `fill` of the view. */
function fitDistance(art: ArtworkObject, camera: THREE.PerspectiveCamera, fill: number) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * camera.aspect;
  return Math.max(art.outerH / (2 * tanV), art.outerW / (2 * tanH)) / fill;
}

export function computeStops(
  room: RoomObject,
  artworks: ArtworkObject[],
  order: string[],
  camera: THREE.PerspectiveCamera,
): Stop[] {
  const { shape } = room;
  const entrance = shape.entrance();
  const entrancePos = new THREE.Vector3(entrance.x, EYE_HEIGHT, entrance.z);
  const stops: Stop[] = [{ pose: { position: entrancePos, yaw: entrance.yaw, pitch: -0.03 }, artwork: null }];

  for (const id of order) {
    const art = artworks.find((a) => a.data.id === id);
    if (!art) continue;
    const { wall, position, height } = art.data;
    const p = shape.place(wall, position, height, art.outerW);
    const across = shape.freeDistance(p.position, p.normal);
    const dist = THREE.MathUtils.clamp(fitDistance(art, camera, 0.62), 1.1, across - 0.8);

    const stand = p.position.clone().addScaledVector(p.normal, dist).setY(EYE_HEIGHT);
    shape.constrain(stand, 0.5);

    const target = p.position.clone().addScaledVector(p.normal, art.depth);
    const { yaw, pitch } = lookAtYawPitch(stand, target);
    stops.push({ pose: { position: stand, yaw, pitch }, artwork: art.data });
  }
  return stops;
}
