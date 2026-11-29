import * as THREE from 'three';
import type { FloorPlan } from '../../data/floorplan';
import type { EntrancePose, RoomMaterials, RoomShape, WallPlacement } from './RoomShape';
import { buildStraightWall, SKIRTING_D } from './walls';

interface Edge {
  id: string;
  a: THREE.Vector2;
  b: THREE.Vector2;
  center: THREE.Vector3;
  /** Unit inward normal (x, z). */
  normal: THREE.Vector2;
  rotationY: number;
  length: number;
  /** Whether the room turns away from this wall at its start / end vertex (an inner corner). */
  reflexA: boolean;
  reflexB: boolean;
}

const _p = new THREE.Vector2();
const _c = new THREE.Vector2();

function closestOnSegment(p: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2, out: THREE.Vector2) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const t = THREE.MathUtils.clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / (abx * abx + aby * aby), 0, 1);
  return out.set(a.x + abx * t, a.y + aby * t);
}

/** Simple polygon room (straight walls). Vectors are (x, z) packed as Vector2(x, y = z). */
export class PolygonShape implements RoomShape {
  readonly walls: readonly string[];
  readonly center: THREE.Vector3;
  private readonly pts: THREE.Vector2[];
  private readonly edges: Edge[];
  private readonly byId = new Map<string, Edge>();
  /** Inner corners as [vertex, unit bisector pointing into the room, 1 / sin(half angle)]. */
  private readonly reflex: { v: THREE.Vector2; dir: THREE.Vector2; scale: number }[] = [];

  constructor(
    plan: FloorPlan,
    private readonly height: number,
    private readonly entrancePose: EntrancePose,
    center: [number, number],
  ) {
    this.pts = plan.outline.map(([x, z]) => new THREE.Vector2(x, z));
    this.walls = plan.walls;
    this.center = new THREE.Vector3(center[0], 0, center[1]);

    const n = this.pts.length;
    // Sign of the outline's winding, so either orientation works.
    let area2 = 0;
    for (let i = 0; i < n; i++) {
      const a = this.pts[i]!;
      const b = this.pts[(i + 1) % n]!;
      area2 += a.x * b.y - b.x * a.y;
    }
    const sign = Math.sign(area2);

    this.edges = this.pts.map((a, i) => {
      const b = this.pts[(i + 1) % n]!;
      const dir = b.clone().sub(a);
      const length = dir.length();
      dir.divideScalar(length);
      // Interior side of the edge (left of travel for a positive-area outline).
      const normal = new THREE.Vector2(-dir.y * sign, dir.x * sign);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      return {
        id: plan.walls[i]!,
        a,
        b,
        center: new THREE.Vector3(mid.x, 0, mid.y),
        normal,
        rotationY: Math.atan2(normal.x, normal.y),
        length,
        reflexA: false,
        reflexB: false,
      };
    });

    // A vertex is an inner (reflex) corner when the next edge turns toward the outside.
    for (let i = 0; i < n; i++) {
      const e0 = this.edges[i]!;
      const e1 = this.edges[(i + 1) % n]!;
      const d1 = e1.b.clone().sub(e1.a);
      const reflex = d1.dot(e0.normal) < -1e-9;
      e0.reflexB = reflex;
      e1.reflexA = reflex;
      if (reflex) {
        const dir = e0.normal.clone().add(e1.normal).normalize();
        // Stepping `c / dir·n` along the bisector puts the point `c` from both walls.
        this.reflex.push({ v: e0.b, dir, scale: 1 / Math.max(0.2, dir.dot(e0.normal)) });
      }
    }
    for (const e of this.edges) this.byId.set(e.id, e);
  }

  private edge(wall: string): Edge {
    const e = this.byId.get(wall);
    if (!e) throw new Error(`unknown wall "${wall}"`);
    return e;
  }

  wallLength(wall: string) {
    return this.edge(wall).length;
  }

  place(wall: string, offset: number, height: number): WallPlacement {
    const e = this.edge(wall);
    const normal = new THREE.Vector3(e.normal.x, 0, e.normal.y);
    const right = new THREE.Vector3(normal.z, 0, -normal.x);
    const position = e.center.clone().addScaledVector(right, offset).setY(height);
    return { position, rotationY: e.rotationY, normal, standoff: 0 };
  }

  private contains(x: number, z: number): boolean {
    let inside = false;
    const pts = this.pts;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i]!;
      const b = pts[j]!;
      if (a.y > z !== b.y > z && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  constrain(p: THREE.Vector3, margin: number) {
    _p.set(p.x, p.z);
    // A few relaxation passes settle corners where two walls push at once.
    for (let pass = 0; pass < 4; pass++) {
      const inside = this.contains(_p.x, _p.y);
      let moved = false;
      if (!inside) {
        // Snap to the nearest wall, then step in.
        let best = Infinity;
        let bestEdge: Edge | null = null;
        const hit = new THREE.Vector2();
        for (const e of this.edges) {
          closestOnSegment(_p, e.a, e.b, _c);
          const d = _c.distanceToSquared(_p);
          if (d < best) {
            best = d;
            bestEdge = e;
            hit.copy(_c);
          }
        }
        if (bestEdge) _p.copy(hit).addScaledVector(bestEdge.normal, margin);
        moved = true;
      } else {
        // Push away from the closest wall that is too near; the next pass handles the rest.
        let best = margin - 1e-9;
        let bestEdge: Edge | null = null;
        const hit = new THREE.Vector2();
        for (const e of this.edges) {
          closestOnSegment(_p, e.a, e.b, _c);
          const d = _c.distanceTo(_p);
          if (d < best) {
            best = d;
            bestEdge = e;
            hit.copy(_c);
          }
        }
        if (bestEdge) {
          // Near a wall's end (an inner corner) push radially; along the wall push straight out.
          const away = _p.clone().sub(hit);
          const dir = best > 1e-6 ? away.divideScalar(best) : bestEdge.normal;
          _p.copy(hit).addScaledVector(dir, margin);
          moved = true;
        }
      }
      if (!moved) break;
    }
    p.x = _p.x;
    p.z = _p.y;
    return p;
  }

  /** Distance from (x, z) to the nearest wall. */
  private wallDistance(x: number, z: number) {
    _p.set(x, z);
    let best = Infinity;
    for (const e of this.edges) best = Math.min(best, closestOnSegment(_p, e.a, e.b, _c).distanceTo(_p));
    return best;
  }

  isClear(p: THREE.Vector3, margin: number) {
    return this.contains(p.x, p.z) && this.wallDistance(p.x, p.z) >= margin;
  }

  private segmentClear(a: THREE.Vector2, b: THREE.Vector2, margin: number) {
    const steps = Math.max(1, Math.ceil(a.distanceTo(b) / 0.1));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const z = a.y + (b.y - a.y) * t;
      if (!this.contains(x, z) || this.wallDistance(x, z) < margin) return false;
    }
    return true;
  }

  route(from: THREE.Vector3, to: THREE.Vector3, margin: number): THREE.Vector3[] {
    const a = new THREE.Vector2(from.x, from.z);
    const b = new THREE.Vector2(to.x, to.z);
    // The check is a little looser than the corner offset so the corner points themselves pass.
    const check = margin * 0.6;
    if (this.reflex.length === 0 || this.segmentClear(a, b, check)) return [];

    // Shortest path over the visibility graph of start, goal and the stepped-in inner corners.
    const nodes = [a, b, ...this.reflex.map((r) => r.v.clone().addScaledVector(r.dir, margin * r.scale))];
    const n = nodes.length;
    const dist = new Array<number>(n).fill(Infinity);
    const prev = new Array<number>(n).fill(-1);
    const done = new Array<boolean>(n).fill(false);
    dist[0] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i]! < Infinity && (u < 0 || dist[i]! < dist[u]!)) u = i;
      if (u < 0 || u === 1) break;
      done[u] = true;
      for (let v = 0; v < n; v++) {
        if (done[v] || v === u) continue;
        const d = dist[u]! + nodes[u]!.distanceTo(nodes[v]!);
        if (d < dist[v]! && this.segmentClear(nodes[u]!, nodes[v]!, check)) {
          dist[v] = d;
          prev[v] = u;
        }
      }
    }
    if (prev[1] === -1) return []; // no clear way round; let the caller walk straight
    const path: THREE.Vector3[] = [];
    for (let v = prev[1]!; v > 0; v = prev[v]!) path.unshift(new THREE.Vector3(nodes[v]!.x, 0, nodes[v]!.y));
    return path;
  }

  freeDistance(from: THREE.Vector3, dir: THREE.Vector3) {
    const ox = from.x;
    const oz = from.z;
    const len = Math.hypot(dir.x, dir.z) || 1;
    const dx = dir.x / len;
    const dz = dir.z / len;
    let t = Infinity;
    for (const e of this.edges) {
      const ex = e.b.x - e.a.x;
      const ez = e.b.y - e.a.y;
      const denom = dx * ez - dz * ex;
      if (Math.abs(denom) < 1e-12) continue;
      const ax = e.a.x - ox;
      const az = e.a.y - oz;
      const s = (ax * ez - az * ex) / denom; // along the ray
      const u = (ax * dz - az * dx) / denom; // along the edge
      if (s > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9) t = Math.min(t, s);
    }
    return t;
  }

  entrance(): EntrancePose {
    return { ...this.entrancePose };
  }

  ambientLightPositions(): [number, number][] {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of this.pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.y);
      maxZ = Math.max(maxZ, p.y);
    }
    const cols = Math.max(1, Math.round((maxX - minX) / 5));
    const rows = Math.max(1, Math.round((maxZ - minZ) / 5));
    const out: [number, number][] = [];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = minX + ((i + 0.5) / cols) * (maxX - minX);
        const z = minZ + ((j + 0.5) / rows) * (maxZ - minZ);
        if (this.contains(x, z)) out.push([x, z]);
      }
    }
    if (out.length === 0) out.push([this.center.x, this.center.z]);
    return out;
  }

  buildGeometry(m: RoomMaterials) {
    const group = new THREE.Group();
    const h = this.height;

    // Floor: rotated -90° about x maps shape (x, y) to world (x, -y), so feed (x, -z).
    const floorShape = new THREE.Shape(this.pts.map((p) => new THREE.Vector2(p.x, -p.y)));
    m.floorMap.repeat.set(1 / m.floorTileSize, 1 / m.floorTileSize);
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(floorShape), m.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floor.name = 'floor';
    group.add(floor);

    // Ceiling: rotated +90° maps shape (x, y) to world (x, y), so feed (x, z).
    const ceilShape = new THREE.Shape(this.pts.map((p) => new THREE.Vector2(p.x, p.y)));
    const ceiling = new THREE.Mesh(new THREE.ShapeGeometry(ceilShape), m.ceiling);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = h;
    ceiling.name = 'ceiling';
    group.add(ceiling);

    for (const e of this.edges) {
      // At inner corners the skirting runs on past the wall end so the two boards meet.
      const right = new THREE.Vector2(e.normal.y, -e.normal.x);
      const aIsRight = e.a.clone().sub(e.b).dot(right) > 0;
      const extRight = (aIsRight ? e.reflexA : e.reflexB) ? SKIRTING_D : 0;
      const extLeft = (aIsRight ? e.reflexB : e.reflexA) ? SKIRTING_D : 0;
      group.add(...buildStraightWall(e.id, e.center, e.rotationY, e.length, h, m, { extLeft, extRight }));
    }
    return group;
  }
}
