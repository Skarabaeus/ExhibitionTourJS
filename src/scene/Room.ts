import * as THREE from 'three';
import type { Room } from '../data/schema';
import { createConcreteTexture, createPlankFloorTexture } from '../textures/procedural';
import { lFloorPlan } from '../data/floorplan';
import { CircularShape } from './room/CircularShape';
import { PolygonShape } from './room/PolygonShape';
import { RectShape } from './room/RectShape';
import type { RoomMaterials, RoomShape } from './room/RoomShape';

export type { RoomShape, WallPlacement } from './room/RoomShape';

export interface RoomObject {
  group: THREE.Group;
  room: Room;
  shape: RoomShape;
}

export function createShape(room: Room): RoomShape {
  switch (room.shape) {
    case 'rect':
      return new RectShape(room);
    case 'L':
      return createLShape(room);
    case 'circle':
    case 'ring':
      return new CircularShape(room.radius!, room.innerRadius ?? 0, room.height);
  }
}

function createLShape(room: Room): RoomShape {
  const notch = room.notch!;
  const mx = notch.corner.includes('e') ? 1 : -1;
  const mz = notch.corner.includes('n') ? 1 : -1;
  // The arm running along x (away from the notch side in z) and the block where both arms meet.
  const armZ = (mz * notch.depth) / 2;
  const blockX = (-mx * notch.width) / 2;
  return new PolygonShape(
    lFloorPlan(room.width, room.depth, notch),
    room.height,
    // Enter at the far end of the x-arm, looking down it toward the bend.
    { x: mx * (room.width / 2 - 1.2), z: armZ, yaw: (mx * Math.PI) / 2 },
    [blockX, armZ],
  );
}

/** Generated once per kind: building a floor texture is slow, and levels are rebuilt on every visit. */
const floorTextures = new Map<Room['floor'], THREE.Texture>();

function createMaterials(room: Room): RoomMaterials {
  const oak = room.floor === 'oak';
  let base = floorTextures.get(room.floor);
  if (!base) floorTextures.set(room.floor, (base = oak ? createPlankFloorTexture() : createConcreteTexture()));
  // A clone shares the image (and GPU upload) but has its own repeat, which each shape sets.
  const floorMap = base.clone();
  return {
    floorMap,
    floorTileSize: oak ? 1.2 : 3,
    floor: new THREE.MeshStandardMaterial({ map: floorMap, roughness: oak ? 0.55 : 0.7, metalness: 0 }),
    ceiling: new THREE.MeshStandardMaterial({ color: '#fbfbfa', roughness: 1 }),
    wall: new THREE.MeshStandardMaterial({ color: room.wallColor, roughness: 0.92, metalness: 0 }),
    skirting: new THREE.MeshStandardMaterial({ color: '#f7f7f5', roughness: 0.6 }),
  };
}

export function buildRoom(room: Room): RoomObject {
  const shape = createShape(room);
  const group = shape.buildGeometry(createMaterials(room));
  group.name = 'room';
  return { group, room, shape };
}
