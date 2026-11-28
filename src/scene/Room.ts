import * as THREE from 'three';
import type { Room, WallId } from '../data/schema';
import { createConcreteTexture, createPlankFloorTexture } from '../textures/procedural';

export interface WallPlacement {
  position: THREE.Vector3;
  rotationY: number;
  /** Unit normal pointing from the wall into the room. */
  normal: THREE.Vector3;
}

export interface RoomObject {
  group: THREE.Group;
  room: Room;
  /** Placement on a wall: offset from the wall's center (right = positive when facing it), height above floor. */
  place(wall: WallId, offset: number, height: number): WallPlacement;
  wallLength(wall: WallId): number;
}

const SKIRTING_H = 0.08;
const SKIRTING_D = 0.015;

export function buildRoom(room: Room): RoomObject {
  const { width: w, depth: d, height: h } = room;
  const group = new THREE.Group();
  group.name = 'room';

  // Floor
  const floorTex = room.floor === 'oak' ? createPlankFloorTexture() : createConcreteTexture();
  const tileSize = room.floor === 'oak' ? 1.2 : 3; // meters per texture repeat
  floorTex.repeat.set(w / tileSize, d / tileSize);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: room.floor === 'oak' ? 0.55 : 0.7, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = 'floor';
  group.add(floor);

  // Ceiling
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ color: '#fbfbfa', roughness: 1 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = h;
  ceiling.name = 'ceiling';
  group.add(ceiling);

  const wallMat = new THREE.MeshStandardMaterial({ color: room.wallColor, roughness: 0.92, metalness: 0 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: '#f7f7f5', roughness: 0.6 });

  const walls: Record<WallId, { center: THREE.Vector3; rotationY: number; length: number }> = {
    north: { center: new THREE.Vector3(0, 0, -d / 2), rotationY: 0, length: w },
    south: { center: new THREE.Vector3(0, 0, d / 2), rotationY: Math.PI, length: w },
    east: { center: new THREE.Vector3(w / 2, 0, 0), rotationY: -Math.PI / 2, length: d },
    west: { center: new THREE.Vector3(-w / 2, 0, 0), rotationY: Math.PI / 2, length: d },
  };

  for (const [id, wall] of Object.entries(walls)) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wall.length, h), wallMat);
    mesh.position.copy(wall.center).setY(h / 2);
    mesh.rotation.y = wall.rotationY;
    mesh.receiveShadow = true;
    mesh.name = `wall-${id}`;
    group.add(mesh);

    const skirting = new THREE.Mesh(new THREE.BoxGeometry(wall.length, SKIRTING_H, SKIRTING_D), skirtMat);
    const n = new THREE.Vector3(Math.sin(wall.rotationY), 0, Math.cos(wall.rotationY));
    skirting.position.copy(wall.center).addScaledVector(n, SKIRTING_D / 2).setY(SKIRTING_H / 2);
    skirting.rotation.y = wall.rotationY;
    skirting.receiveShadow = true;
    group.add(skirting);
  }

  return {
    group,
    room,
    wallLength: (wall) => walls[wall].length,
    place(wall, offset, height) {
      const def = walls[wall];
      const normal = new THREE.Vector3(Math.sin(def.rotationY), 0, Math.cos(def.rotationY));
      const right = new THREE.Vector3(Math.cos(def.rotationY), 0, -Math.sin(def.rotationY));
      const position = def.center.clone().addScaledVector(right, offset).setY(height);
      return { position, rotationY: def.rotationY, normal };
    },
  };
}
