import * as THREE from 'three';
import { yawPitchFromCamera } from './pose';

export interface FreeLookOptions {
  eyeHeight: number;
  speed: number; // m/s
  lookSensitivity: number; // radians per pixel
  /** Keeps the camera on the walkable floor (mutates xz in place). */
  constrain: (p: THREE.Vector3) => void;
  /** Whether wheel events should be used (otherwise the page scrolls). */
  wheelAllowed: () => boolean;
}

/**
 * Free walking: drag to look around, WASD / arrow keys to walk,
 * mouse wheel or on-screen joystick (see setStick) to step forward/back.
 */
export class FreeLook {
  enabled = false;
  /** Called whenever the camera rotates or moves from direct input. */
  onChange: () => void = () => {};

  private yaw = 0;
  private pitch = 0;
  private keys = new Set<string>();
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private wheelImpulse = 0;
  private stickF = 0;
  private stickR = 0;
  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly element: HTMLElement,
    private readonly opts: FreeLookOptions,
  ) {
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerUp);
    element.addEventListener('wheel', this.onWheel, { passive: false });
    element.addEventListener('keydown', this.onKeyDown);
    element.addEventListener('keyup', this.onKeyUp);
    element.addEventListener('blur', this.onBlur);
  }

  /** Adopt the camera's current position/orientation (after a guided walk). */
  syncFromCamera() {
    const { yaw, pitch } = yawPitchFromCamera(this.camera);
    this.yaw = yaw;
    this.pitch = pitch;
    this.camera.position.y = this.opts.eyeHeight;
    this.applyRotation();
  }

  /**
   * Analog walking input in [-1, 1], e.g. from a touch joystick. Not cleared
   * by reset() or blur: the joystick owns it and sends 0 on release.
   */
  setStick(forward: number, right: number) {
    this.stickF = forward;
    this.stickR = right;
    this.onChange();
  }

  /** Advances movement; returns true if the camera changed. */
  update(dt: number): boolean {
    if (!this.enabled) return false;
    let moveF = this.stickF, moveR = this.stickR;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has('KeyD')) moveR += 1;
    if (this.keys.has('KeyA')) moveR -= 1;
    let turn = 0;
    if (this.keys.has('ArrowLeft')) turn += 1;
    if (this.keys.has('ArrowRight')) turn -= 1;

    const wheel = this.wheelImpulse;
    this.wheelImpulse = 0;
    if (!moveF && !moveR && !turn && !wheel) return false;

    if (turn) {
      this.yaw += turn * 1.6 * dt;
      this.applyRotation();
    }

    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const p = this.camera.position;
    // Caps diagonal key presses at full speed; analog stick input below 1 stays slower.
    const len = Math.max(1, Math.hypot(moveF, moveR));
    p.addScaledVector(this.forward, (moveF / len) * this.opts.speed * dt + wheel);
    p.addScaledVector(this.right, (moveR / len) * this.opts.speed * dt);
    this.opts.constrain(p);
    return true;
  }

  dispose() {
    const el = this.element;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('keydown', this.onKeyDown);
    el.removeEventListener('keyup', this.onKeyUp);
    el.removeEventListener('blur', this.onBlur);
  }

  /** Clears held keys / drags, e.g. when the mode switches away. */
  reset() {
    this.keys.clear();
    this.dragging = false;
    this.wheelImpulse = 0;
  }

  private applyRotation() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private onPointerDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    this.dragging = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.element.focus({ preventScroll: true });
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.enabled || !this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.yaw += dx * this.opts.lookSensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * this.opts.lookSensitivity, -0.9, 0.9);
    this.applyRotation();
    this.onChange();
  };

  private onPointerUp = () => {
    this.dragging = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.enabled || !this.opts.wheelAllowed()) return;
    e.preventDefault();
    this.wheelImpulse += THREE.MathUtils.clamp(-e.deltaY * 0.003, -0.5, 0.5);
    this.onChange();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.enabled || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code.startsWith('Arrow')) e.preventDefault();
    this.keys.add(e.code);
    this.onChange();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.reset();
  };
}
