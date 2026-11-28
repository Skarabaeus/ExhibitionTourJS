import * as THREE from 'three';
import { poseToQuaternion, type Pose } from './pose';

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Walks the camera from its current pose to a target pose.
 * Position follows a quadratic curve bowed toward the room's center, so the
 * walk doesn't hug the walls. On long walks the view turns toward the walking
 * direction halfway, like a visitor would; short hops just pan.
 */
export class CameraTween {
  private curve: THREE.QuadraticBezierCurve3 | null = null;
  private q0 = new THREE.Quaternion();
  private qMid = new THREE.Quaternion();
  private q1 = new THREE.Quaternion();
  private elapsed = 0;
  private duration = 0;
  private onDone: (() => void) | null = null;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  get active() {
    return this.curve !== null;
  }

  start(to: Pose, roomCenter: THREE.Vector3, opts: { instant?: boolean; onDone?: () => void } = {}) {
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

    const mid = from.clone().lerp(to.position, 0.5);
    const center = roomCenter.clone().setY(mid.y);
    const control = mid.clone().lerp(center, THREE.MathUtils.clamp(dist / 12, 0, 0.45));
    this.curve = new THREE.QuadraticBezierCurve3(from, control, to.position.clone());

    // Orientation at the halfway point: between start and end view, pulled
    // toward the walking direction the longer the walk is.
    this.qMid.slerpQuaternions(this.q0, this.q1, 0.5);
    const tangent = this.curve.getTangent(0.5).setY(0);
    if (tangent.lengthSq() > 1e-6) {
      const travelYaw = Math.atan2(-tangent.x, -tangent.z);
      const travel = poseToQuaternion(travelYaw, -0.05);
      this.qMid.slerp(travel, THREE.MathUtils.smoothstep(dist, 2.5, 6) * 0.85);
    }

    const angle = this.q0.angleTo(this.q1);
    this.duration = THREE.MathUtils.clamp(0.7 + dist * 0.32 + angle * 0.25, 0.7, 3.2);
    this.elapsed = 0;
    this.onDone = opts.onDone ?? null;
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
    this.curve.getPoint(s, this.camera.position);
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
