import * as THREE from 'three';
import type { RoomShape } from '../scene/room/RoomShape';
import { poseToQuaternion, type Pose } from './pose';

/** The parts of a room shape a walk needs. */
export type WalkSpace = Pick<RoomShape, 'center' | 'route' | 'isClear'>;

/** Distance corner points keep from the walls. */
const ROUTE_MARGIN = 0.8;
/** A curve closer than this to a wall is rejected for a plainer one. */
const MIN_CLEARANCE = 0.3;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Walks the camera from its current pose to a target pose.
 * Position follows a quadratic curve bowed toward the room's center, so the
 * walk doesn't hug the walls. Where a wall is in the way (e.g. round the inside
 * of an L) it follows a smooth curve through the corners the room suggests,
 * at an even pace. On long walks the view turns toward the walking
 * direction halfway, like a visitor would; short hops just pan.
 */
export class CameraTween {
  private curve: THREE.Curve<THREE.Vector3> | null = null;
  /** Sample by arc length (even speed) rather than by curve parameter. */
  private uniform = false;
  private q0 = new THREE.Quaternion();
  private qMid = new THREE.Quaternion();
  private q1 = new THREE.Quaternion();
  private elapsed = 0;
  private duration = 0;
  private onDone: (() => void) | null = null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly space: WalkSpace,
  ) {}

  get active() {
    return this.curve !== null;
  }

  start(to: Pose, opts: { instant?: boolean; onDone?: () => void } = {}) {
    const from = this.camera.position.clone();
    this.q0.copy(this.camera.quaternion);
    poseToQuaternion(to.yaw, to.pitch, this.q1);

    const dist = from.distanceTo(to.position);
    if (opts.instant || dist < 1e-3 && this.q0.angleTo(this.q1) < 1e-3) {
      this.camera.position.copy(to.position);
      this.camera.quaternion.copy(this.q1);
      this.curve = null;
      opts.onDone?.();
      return;
    }

    this.curve = this.buildCurve(from, to.position.clone(), dist);
    const pathLength = this.uniform ? this.curve.getLength() : dist;

    // Orientation at the halfway point: between start and end view, pulled
    // toward the walking direction the longer the walk is.
    this.qMid.slerpQuaternions(this.q0, this.q1, 0.5);
    const tangent = (this.uniform ? this.curve.getTangentAt(0.5) : this.curve.getTangent(0.5)).setY(0);
    if (tangent.lengthSq() > 1e-6) {
      const travelYaw = Math.atan2(-tangent.x, -tangent.z);
      const travel = poseToQuaternion(travelYaw, -0.05);
      this.qMid.slerp(travel, THREE.MathUtils.smoothstep(pathLength, 2.5, 6) * 0.85);
    }

    const angle = this.q0.angleTo(this.q1);
    this.duration = THREE.MathUtils.clamp(0.7 + pathLength * 0.32 + angle * 0.25, 0.7, 3.2);
    this.elapsed = 0;
    this.onDone = opts.onDone ?? null;
  }

  private buildCurve(from: THREE.Vector3, to: THREE.Vector3, dist: number): THREE.Curve<THREE.Vector3> {
    const corners = this.space.route(from, to, ROUTE_MARGIN);
    if (corners.length === 0) {
      this.uniform = false;
      const mid = from.clone().lerp(to, 0.5);
      const center = this.space.center.clone().setY(mid.y);
      const control = mid.clone().lerp(center, THREE.MathUtils.clamp(dist / 12, 0, 0.45));
      const bowed = new THREE.QuadraticBezierCurve3(from, control, to);
      return this.clear(bowed) ? bowed : new THREE.LineCurve3(from, to);
    }

    this.uniform = true;
    // Corner points at eye height, easing from the start height to the end height.
    const points = [from, ...corners.map((c, i) => c.setY(THREE.MathUtils.lerp(from.y, to.y, (i + 1) / (corners.length + 1)))), to];
    const smooth = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    if (this.clear(smooth)) return smooth;
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < points.length - 1; i++) path.add(new THREE.LineCurve3(points[i]!, points[i + 1]!));
    return path;
  }

  /** Whether the curve keeps its distance from the walls (ignoring the very ends). */
  private clear(curve: THREE.Curve<THREE.Vector3>): boolean {
    const n = Math.max(8, Math.ceil(curve.getLength() / 0.15));
    const p = new THREE.Vector3();
    for (let i = 1; i < n; i++) if (!this.space.isClear(curve.getPoint(i / n, p), MIN_CLEARANCE)) return false;
    return true;
  }

  cancel() {
    this.curve = null;
    this.onDone = null;
  }

  /** Returns true while animating. */
  update(dt: number): boolean {
    if (!this.curve) return false;
    this.elapsed += dt;
    const t = Math.min(1, this.elapsed / this.duration);
    const s = easeInOutCubic(t);
    if (this.uniform) this.curve.getPointAt(s, this.camera.position);
    else this.curve.getPoint(s, this.camera.position);
    if (s < 0.5) this.camera.quaternion.slerpQuaternions(this.q0, this.qMid, s * 2);
    else this.camera.quaternion.slerpQuaternions(this.qMid, this.q1, (s - 0.5) * 2);

    if (t >= 1) {
      const done = this.onDone;
      this.curve = null;
      this.onDone = null;
      done?.();
    }
    return true;
  }
}
