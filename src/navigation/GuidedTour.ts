import * as THREE from 'three';
import { CameraTween, type WalkSpace } from './CameraTween';
import type { Stop } from './pose';

export interface GuidedTourOptions {
  /** Room the walks between stops have to fit in. */
  space: WalkSpace;
  reducedMotion: boolean;
  /** How far the visitor may look around at a stop (radians). */
  maxLookYaw: number;
  maxLookPitch: number;
  lookSensitivity: number;
  /** Whether wheel events should be used (otherwise the page scrolls). */
  wheelAllowed: () => boolean;
}

/**
 * Guided walk between stops (entrance + one per artwork).
 *   next: → ↓ Space PageDown D, wheel down, swipe left
 *   prev: ← ↑ PageUp A, wheel up, swipe right
 *   Home / End: first / last stop
 *   drag: look around a little at the current stop
 */
export class GuidedTour {
  enabled = true;
  /** Called when the target stop changes (at the start of the walk). */
  onStopChange: (index: number, stop: Stop) => void = () => {};
  /** Called when the camera arrives at a stop. */
  onArrive: (index: number, stop: Stop) => void = () => {};
  /** Called on next() at the last stop (+1) or prev() at the first (−1), e.g. to change level. */
  onEdge: (direction: 1 | -1) => void = () => {};

  private stops: Stop[] = [];
  private _index = 0;
  private tween: CameraTween;
  private yawOffset = 0;
  private pitchOffset = 0;
  private lookDirty = false;
  private drag: { x: number; y: number; startX: number; startY: number; t: number; touch: boolean; yaw0: number; pitch0: number } | null = null;
  private wheelAcc = 0;
  private wheelLockedUntil = 0;
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly element: HTMLElement,
    private readonly opts: GuidedTourOptions,
  ) {
    this.tween = new CameraTween(camera, opts.space);
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerCancel);
    element.addEventListener('wheel', this.onWheel, { passive: false });
    element.addEventListener('keydown', this.onKeyDown);
  }

  get index() {
    return this._index;
  }

  get count() {
    return this.stops.length;
  }

  get animating() {
    return this.tween.active;
  }

  get current(): Stop | undefined {
    return this.stops[this._index];
  }

  getStops(): readonly Stop[] {
    return this.stops;
  }

  /** Replace stops (e.g. after a resize). Keeps the index; snaps to the new pose if idle. */
  setStops(stops: Stop[], snap: boolean) {
    this.stops = stops;
    this._index = Math.min(this._index, stops.length - 1);
    if (snap && !this.tween.active && this.current) this.applyPose();
  }

  goTo(index: number, opts: { instant?: boolean } = {}) {
    if (!this.stops.length) return;
    const i = THREE.MathUtils.clamp(index, 0, this.stops.length - 1);
    const changed = i !== this._index;
    this._index = i;
    this.yawOffset = this.pitchOffset = 0;
    const stop = this.stops[i];
    if (changed || opts.instant) this.onStopChange(i, stop);
    this.tween.start(stop.pose, {
      instant: opts.instant || this.opts.reducedMotion,
      onDone: () => this.onArrive(i, stop),
    });
    this.lookDirty = true;
  }

  next() {
    if (this._index < this.stops.length - 1) this.goTo(this._index + 1);
    else this.onEdge(1);
  }

  prev() {
    if (this._index > 0) this.goTo(this._index - 1);
    else this.onEdge(-1);
  }

  /** Index of the stop whose position is closest to the camera. */
  nearestStop(): number {
    let best = 0, bestD = Infinity;
    this.stops.forEach((s, i) => {
      const d = s.pose.position.distanceToSquared(this.camera.position);
      if (d < bestD) (bestD = d), (best = i);
    });
    return best;
  }

  /** Advances the walk animation; returns true if the camera changed. */
  update(dt: number): boolean {
    const moved = this.tween.update(dt);
    const look = this.lookDirty;
    this.lookDirty = false;
    return moved || look;
  }

  dispose() {
    this.tween.cancel();
    const el = this.element;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerCancel);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('keydown', this.onKeyDown);
  }

  private applyPose() {
    const stop = this.current;
    if (!stop) return;
    this.camera.position.copy(stop.pose.position);
    this.camera.quaternion.setFromEuler(
      this.euler.set(stop.pose.pitch + this.pitchOffset, stop.pose.yaw + this.yawOffset, 0, 'YXZ'),
    );
    this.lookDirty = true;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    this.element.focus({ preventScroll: true });
    this.drag = {
      x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY,
      t: performance.now(), touch: e.pointerType === 'touch',
      yaw0: this.yawOffset, pitch0: this.pitchOffset,
    };
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.enabled || !this.drag || this.tween.active) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    const s = this.opts.lookSensitivity;
    this.yawOffset = THREE.MathUtils.clamp(this.yawOffset + dx * s, -this.opts.maxLookYaw, this.opts.maxLookYaw);
    this.pitchOffset = THREE.MathUtils.clamp(this.pitchOffset + dy * s, -this.opts.maxLookPitch, this.opts.maxLookPitch);
    this.applyPose();
  };

  private onPointerUp = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    if (!this.enabled || !d || !d.touch) return;
    // Quick horizontal flick on touch = next / previous.
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (performance.now() - d.t < 350 && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) {
      this.yawOffset = d.yaw0;
      this.pitchOffset = d.pitch0;
      if (dx < 0) this.next();
      else this.prev();
    }
  };

  private onPointerCancel = () => {
    this.drag = null;
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.enabled || !this.opts.wheelAllowed()) return;
    e.preventDefault();
    const now = performance.now();
    // Swallow trackpad inertia while walking and shortly after.
    if (this.tween.active || now < this.wheelLockedUntil) {
      this.wheelLockedUntil = now + 250;
      this.wheelAcc = 0;
      return;
    }
    this.wheelAcc += e.deltaY;
    if (Math.abs(this.wheelAcc) > 40) {
      const dir = Math.sign(this.wheelAcc);
      this.wheelAcc = 0;
      this.wheelLockedUntil = now + 250;
      if (dir > 0) this.next();
      else this.prev();
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.enabled || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.repeat && this.tween.active) {
      e.preventDefault();
      return;
    }
    switch (e.code) {
      case 'ArrowRight': case 'ArrowDown': case 'Space': case 'PageDown': case 'KeyD':
        this.next();
        break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'KeyA':
        this.prev();
        break;
      case 'Home':
        this.goTo(0);
        break;
      case 'End':
        this.goTo(this.stops.length - 1);
        break;
      default:
        return;
    }
    e.preventDefault();
  };
}
