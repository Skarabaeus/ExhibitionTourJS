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

/** How far to stand so a w × h box fills about `fill` of the view. */
function fitDistance(w: number, h: number, camera: THREE.PerspectiveCamera, fill: number) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const tanH = tanV * camera.aspect;
  return Math.max(h / (2 * tanV), w / (2 * tanH)) / fill;
}

/** What a stop should frame: the artwork, plus its wall label. Relative to the artwork's center. */
function viewBox(art: ArtworkObject) {
  let [x0, x1, y0, y1] = [-art.outerW / 2, art.outerW / 2, -art.outerH / 2, art.outerH / 2];
  const l = art.label;
  if (l) {
    x0 = Math.min(x0, l.x - l.w / 2);
    x1 = Math.max(x1, l.x + l.w / 2);
    y0 = Math.min(y0, l.y - l.h / 2);
    y1 = Math.max(y1, l.y + l.h / 2);
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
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
    const box = viewBox(art);
    const p = shape.place(wall, position + box.cx, height + box.cy, box.w);
    const across = shape.freeDistance(p.position, p.normal);
    const dist = THREE.MathUtils.clamp(fitDistance(box.w, box.h, camera, 0.62), 1.1, across - 0.8);

    const stand = p.position.clone().addScaledVector(p.normal, dist).setY(EYE_HEIGHT);
    shape.constrain(stand, 0.5);

    const target = p.position.clone().addScaledVector(p.normal, art.depth);
    const { yaw, pitch } = lookAtYawPitch(stand, target);
    stops.push({ pose: { position: stand, yaw, pitch }, artwork: art.data });
  }
  return stops;
}
