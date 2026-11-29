import * as THREE from 'three';
import type { RectWallId, Room } from '../../data/schema';
import type { EntrancePose, RoomMaterials, RoomShape, WallPlacement } from './RoomShape';
import { buildStraightWall } from './walls';

interface WallDef {
  center: THREE.Vector3;
  rotationY: number;
  length: number;
}

export class RectShape implements RoomShape {
  readonly walls: readonly RectWallId[] = ['north', 'south', 'east', 'west'];
  readonly center = new THREE.Vector3();
  private readonly defs: Record<RectWallId, WallDef>;

  constructor(private readonly room: Room) {
    const { width: w, depth: d } = room;
    this.defs = {
      north: { center: new THREE.Vector3(0, 0, -d / 2), rotationY: 0, length: w },
      south: { center: new THREE.Vector3(0, 0, d / 2), rotationY: Math.PI, length: w },
      east: { center: new THREE.Vector3(w / 2, 0, 0), rotationY: -Math.PI / 2, length: d },
      west: { center: new THREE.Vector3(-w / 2, 0, 0), rotationY: Math.PI / 2, length: d },
    };
  }

  private def(wall: string): WallDef {
    const def = this.defs[wall as RectWallId];
    if (!def) throw new Error(`unknown wall "${wall}"`);
    return def;
  }

  wallLength(wall: string) {
    return this.def(wall).length;
  }

  place(wall: string, offset: number, height: number): WallPlacement {
    const def = this.def(wall);
    const normal = new THREE.Vector3(Math.sin(def.rotationY), 0, Math.cos(def.rotationY));
    const right = new THREE.Vector3(Math.cos(def.rotationY), 0, -Math.sin(def.rotationY));
    const position = def.center.clone().addScaledVector(right, offset).setY(height);
    return { position, rotationY: def.rotationY, normal, standoff: 0 };
  }

  constrain(p: THREE.Vector3, margin: number) {
    const hw = this.room.width / 2 - margin;
    const hd = this.room.depth / 2 - margin;
    p.x = THREE.MathUtils.clamp(p.x, -hw, hw);
    p.z = THREE.MathUtils.clamp(p.z, -hd, hd);
    return p;
  }

  isClear(p: THREE.Vector3, margin: number) {
    return Math.abs(p.x) <= this.room.width / 2 - margin && Math.abs(p.z) <= this.room.depth / 2 - margin;
  }

  route(): THREE.Vector3[] {
    return []; // convex: every straight walk stays inside
  }

  freeDistance(from: THREE.Vector3, dir: THREE.Vector3) {
    const hw = this.room.width / 2;
    const hd = this.room.depth / 2;
    let t = Infinity;
    if (dir.x > 1e-9) t = Math.min(t, (hw - from.x) / dir.x);
    else if (dir.x < -1e-9) t = Math.min(t, (-hw - from.x) / dir.x);
    if (dir.z > 1e-9) t = Math.min(t, (hd - from.z) / dir.z);
    else if (dir.z < -1e-9) t = Math.min(t, (-hd - from.z) / dir.z);
    return Math.max(0, t);
  }

  entrance(): EntrancePose {
    return { x: 0, z: this.room.depth / 2 - 1.2, yaw: 0 };
  }

  ambientLightPositions(): [number, number][] {
    const { width: w, depth: d } = this.room;
    const cols = Math.max(1, Math.round(w / 5));
    const rows = Math.max(1, Math.round(d / 5));
    const out: [number, number][] = [];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) out.push([((i + 0.5) / cols - 0.5) * w, ((j + 0.5) / rows - 0.5) * d]);
    }
    return out;
  }

  buildGeometry(m: RoomMaterials) {
    const { width: w, depth: d, height: h } = this.room;
    const group = new THREE.Group();

    m.floorMap.repeat.set(w / m.floorTileSize, d / m.floorTileSize);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    group.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m.ceiling);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = h;
    ceiling.name = 'ceiling';
    group.add(ceiling);

    for (const id of this.walls) {
      const def = this.defs[id];
      group.add(...buildStraightWall(id, def.center, def.rotationY, def.length, h, m));
    }
    return group;
  }
}
