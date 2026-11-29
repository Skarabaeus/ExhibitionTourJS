import * as THREE from 'three';
import type { EntrancePose, RoomMaterials, RoomShape, WallPlacement } from './RoomShape';
import { SKIRTING_D, SKIRTING_H } from './walls';

/** Largest angle between corner points when walking round a ring (radians). */
const ARC_STEP = Math.PI / 7;

/** How far a flat object of width `w` stands off a circle of radius `r` at its middle vs. its edges. */
function sagitta(r: number, w: number) {
  const half = w / 2;
  return half >= r ? Infinity : r - Math.sqrt(r * r - half * half);
}

/**
 * A round room (`inner` = 0, one wall called `wall`) or a ring-shaped corridor
 * round a central column (walls `outer` and `inner`).
 *
 * `position` on a curved wall is measured along the wall from its north point;
 * positive = to the right when facing the wall, as on straight walls. On the
 * outer wall that runs clockwise seen from above, on the column counter-clockwise.
 */
export class CircularShape implements RoomShape {
  readonly walls: readonly string[];
  readonly center = new THREE.Vector3();
  private readonly outerWall: string;

  constructor(
    private readonly outer: number,
    private readonly inner: number,
    private readonly height: number,
  ) {
    this.outerWall = inner > 0 ? 'outer' : 'wall';
    this.walls = inner > 0 ? ['outer', 'inner'] : ['wall'];
  }

  private radiusOf(wall: string) {
    if (wall === this.outerWall) return this.outer;
    if (wall === 'inner' && this.inner > 0) return this.inner;
    throw new Error(`unknown wall "${wall}"`);
  }

  wallLength(wall: string) {
    return 2 * Math.PI * this.radiusOf(wall);
  }

  place(wall: string, offset: number, height: number, width = 0): WallPlacement {
    const r = this.radiusOf(wall);
    const isOuter = wall === this.outerWall;
    // Angle from north, clockwise seen from above (north = -z, east = +x).
    const theta = (isOuter ? offset : -offset) / r;
    const radial = new THREE.Vector3(Math.sin(theta), 0, -Math.cos(theta));
    const normal = isOuter ? radial.clone().negate() : radial.clone();
    const s = sagitta(r, width);
    const position = radial.multiplyScalar(r).setY(height);
    // On the concave outer wall a flat back would cut in at its edges: bring it forward so
    // the edges touch (the gap behind the middle is hidden). On the column the middle touches
    // and the edges stand off, which shows.
    if (isOuter && Number.isFinite(s)) position.addScaledVector(normal, s);
    const standoff = isOuter && Number.isFinite(s) ? 0 : s;
    return { position, rotationY: Math.atan2(normal.x, normal.z), normal, standoff };
  }

  private clampRadius(r: number, margin: number) {
    const lo = this.inner > 0 ? this.inner + margin : 0;
    return THREE.MathUtils.clamp(r, lo, Math.max(lo, this.outer - margin));
  }

  constrain(p: THREE.Vector3, margin: number) {
    const r = Math.hypot(p.x, p.z);
    const target = this.clampRadius(r, margin);
    if (Math.abs(target - r) < 1e-12) return p;
    if (r < 1e-9) {
      // Dead center of a ring: step out toward the south.
      p.x = 0;
      p.z = target;
    } else {
      p.x *= target / r;
      p.z *= target / r;
    }
    return p;
  }

  isClear(p: THREE.Vector3, margin: number) {
    const r = Math.hypot(p.x, p.z);
    return r <= this.outer - margin && (this.inner <= 0 || r >= this.inner + margin);
  }

  route(from: THREE.Vector3, to: THREE.Vector3, margin: number): THREE.Vector3[] {
    if (this.inner <= 0) return []; // a round room is convex
    const a0 = Math.atan2(from.z, from.x);
    const a1 = Math.atan2(to.z, to.x);
    let delta = a1 - a0;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta)); // shorter way round
    const steps = Math.ceil(Math.abs(delta) / ARC_STEP);
    if (steps <= 1) {
      // Short hop: fine if the straight line misses the column.
      let ok = true;
      for (let i = 1; i < 10 && ok; i++) ok = this.isClear(from.clone().lerp(to, i / 10), margin * 0.6);
      if (ok) return [];
    }
    // Follow the corridor, easing between the start and end distance from the center.
    const r0 = Math.hypot(from.x, from.z);
    const r1 = Math.hypot(to.x, to.z);
    const n = Math.max(2, steps);
    const points: THREE.Vector3[] = [];
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const a = a0 + delta * t;
      const r = this.clampRadius(THREE.MathUtils.lerp(r0, r1, t), margin);
      points.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    return points;
  }

  freeDistance(from: THREE.Vector3, dir: THREE.Vector3) {
    const len = Math.hypot(dir.x, dir.z) || 1;
    const dx = dir.x / len;
    const dz = dir.z / len;
    let best = Infinity;
    for (const r of this.inner > 0 ? [this.outer, this.inner] : [this.outer]) {
      // |from + t·dir| = r
      const b = from.x * dx + from.z * dz;
      const c = from.x * from.x + from.z * from.z - r * r;
      const disc = b * b - c;
      if (disc < 0) continue;
      const sq = Math.sqrt(disc);
      for (const t of [-b - sq, -b + sq]) if (t > 1e-6) best = Math.min(best, t);
    }
    return best;
  }

  entrance(): EntrancePose {
    if (this.inner > 0) {
      // In the corridor at its south end, looking along it to the west.
      return { x: 0, z: (this.outer + this.inner) / 2, yaw: Math.PI / 2 };
    }
    return { x: 0, z: this.outer - 1.2, yaw: 0 };
  }

  ambientLightPositions(): [number, number][] {
    const out: [number, number][] = [];
    const ringR = this.inner > 0 ? (this.outer + this.inner) / 2 : this.outer / 2;
    if (this.inner <= 0) out.push([0, 0]);
    if (this.inner > 0 || this.outer > 4) {
      const count = Math.max(this.inner > 0 ? 4 : 3, Math.round((2 * Math.PI * ringR) / 5));
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        out.push([Math.cos(a) * ringR, Math.sin(a) * ringR]);
      }
    }
    return out;
  }

  buildGeometry(m: RoomMaterials) {
    const group = new THREE.Group();
    const h = this.height;
    const R = this.outer;
    const ri = this.inner;
    // ~25 cm facets: the flat-art placement uses the true circle, so keep them fine.
    const seg = (r: number) => Math.max(48, Math.ceil((2 * Math.PI * r) / 0.25));

    // Floor and ceiling UVs span the outer diameter.
    m.floorMap.repeat.set((2 * R) / m.floorTileSize, (2 * R) / m.floorTileSize);
    const disc = () => (ri > 0 ? new THREE.RingGeometry(ri, R, seg(R), 1) : new THREE.CircleGeometry(R, seg(R)));
    const floor = new THREE.Mesh(disc(), m.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    group.add(floor);

    const ceiling = new THREE.Mesh(disc(), m.ceiling);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = h;
    ceiling.name = 'ceiling';
    group.add(ceiling);

    // The outer wall is seen from inside the cylinder, so it needs back faces.
    const inside = (mat: THREE.Material) => {
      const c = mat.clone();
      c.side = THREE.BackSide;
      return c;
    };
    const wallIn = inside(m.wall);
    const skirtIn = inside(m.skirting);

    const outerWall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, seg(R), 1, true), wallIn);
    outerWall.position.y = h / 2;
    outerWall.receiveShadow = true;
    outerWall.name = `wall-${this.outerWall}`;
    group.add(outerWall);
    group.add(...this.curvedSkirting(R - SKIRTING_D, R, skirtIn, m.skirting, seg(R)));

    if (ri > 0) {
      const column = new THREE.Mesh(new THREE.CylinderGeometry(ri, ri, h, seg(ri), 1, true), m.wall);
      column.position.y = h / 2;
      column.receiveShadow = true;
      column.name = 'wall-inner';
      group.add(column);
      group.add(...this.curvedSkirting(ri + SKIRTING_D, ri, m.skirting, m.skirting, seg(ri)));
    }
    return group;
  }

  /** A skirting band at radius `face` with a top cap back to the wall at `wallR`. */
  private curvedSkirting(face: number, wallR: number, faceMat: THREE.Material, capMat: THREE.Material, segments: number) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(face, face, SKIRTING_H, segments, 1, true), faceMat);
    band.position.y = SKIRTING_H / 2;
    band.receiveShadow = true;
    const cap = new THREE.Mesh(
      new THREE.RingGeometry(Math.min(face, wallR), Math.max(face, wallR), segments, 1),
      capMat,
    );
    cap.rotation.x = -Math.PI / 2;
    cap.position.y = SKIRTING_H;
    return [band, cap];
  }
}
