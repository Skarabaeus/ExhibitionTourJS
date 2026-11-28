import * as THREE from 'three';
import type { RoomMaterials } from './RoomShape';

export const SKIRTING_H = 0.08;
export const SKIRTING_D = 0.015;

/** A flat wall segment with skirting, centered on `center` (floor level) and facing along rotationY. */
export function buildStraightWall(
  id: string,
  center: THREE.Vector3,
  rotationY: number,
  length: number,
  height: number,
  m: RoomMaterials,
  /** Extra skirting length past the wall's left / right end (seen from inside), for inner corners. */
  skirtingExt: { extLeft: number; extRight: number } = { extLeft: 0, extRight: 0 },
): THREE.Mesh[] {
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(length, height), m.wall);
  wall.position.copy(center).setY(height / 2);
  wall.rotation.y = rotationY;
  wall.receiveShadow = true;
  wall.name = `wall-${id}`;

  const { extLeft, extRight } = skirtingExt;
  const skirting = new THREE.Mesh(new THREE.BoxGeometry(length + extLeft + extRight, SKIRTING_H, SKIRTING_D), m.skirting);
  const n = new THREE.Vector3(Math.sin(rotationY), 0, Math.cos(rotationY));
  const right = new THREE.Vector3(Math.cos(rotationY), 0, -Math.sin(rotationY));
  skirting.position
    .copy(center)
    .addScaledVector(n, SKIRTING_D / 2)
    .addScaledVector(right, (extRight - extLeft) / 2)
    .setY(SKIRTING_H / 2);
  skirting.rotation.y = rotationY;
  skirting.receiveShadow = true;

  return [wall, skirting];
}
