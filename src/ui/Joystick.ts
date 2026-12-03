const JOYSTICK_CSS = /* css */ `
.et-stick {
  --_bg: var(--et-ui-bg, rgb(0 0 0 / 0.45));
  --_fg: var(--et-ui-fg, #eee);
  position: absolute; left: 16px; bottom: 16px; z-index: 1;
  width: 112px; height: 112px; border-radius: 50%;
  background: var(--_bg); border: 1px solid color-mix(in srgb, var(--_fg) 25%, transparent);
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  touch-action: none; user-select: none; -webkit-user-select: none;
}
.et-stick[hidden] { display: none; }
.et-stick-knob {
  position: absolute; left: 50%; top: 50%; width: 48px; height: 48px; margin: -24px 0 0 -24px;
  border-radius: 50%; background: color-mix(in srgb, var(--_fg) 55%, transparent);
  pointer-events: none; transition: transform 0.15s ease-out;
}
.et-stick[data-active] .et-stick-knob { transition: none; }
/* Narrow screens: sit above the controls bar, which spans most of the width. */
@media (max-width: 560px) { .et-stick { bottom: 68px; } }
`;

/** Radius (px) the knob can travel from the centre. */
const RANGE = 36;
/** Fraction of the range ignored around the centre. */
const DEAD_ZONE = 0.15;

/**
 * On-screen thumbstick for walking on touch screens. Reports
 * (forward, right) in [-1, 1]: push up to walk forward.
 */
export class Joystick {
  readonly element: HTMLDivElement;
  onChange: (forward: number, right: number) => void = () => {};

  private readonly knob: HTMLDivElement;
  private pointerId: number | null = null;
  private cx = 0;
  private cy = 0;
  private _value: [number, number] = [0, 0];

  constructor(parent: HTMLElement) {
    const root = parent.getRootNode() as Document | ShadowRoot;
    const styleHost = root instanceof ShadowRoot ? root : document.head;
    if (!styleHost.querySelector('style[data-et-stick]')) {
      const style = document.createElement('style');
      style.dataset.etStick = '';
      style.textContent = JOYSTICK_CSS;
      styleHost.append(style);
    }
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';

    this.element = document.createElement('div');
    this.element.className = 'et-stick';
    this.element.hidden = true;
    this.element.setAttribute('aria-hidden', 'true');
    this.knob = document.createElement('div');
    this.knob.className = 'et-stick-knob';
    this.element.append(this.knob);
    parent.append(this.element);

    this.element.addEventListener('pointerdown', this.onPointerDown);
    this.element.addEventListener('pointermove', this.onPointerMove);
    this.element.addEventListener('pointerup', this.onPointerUp);
    this.element.addEventListener('pointercancel', this.onPointerUp);
    this.element.addEventListener('lostpointercapture', this.onPointerUp);
  }

  get value(): [number, number] {
    return this._value;
  }

  setVisible(visible: boolean) {
    this.element.hidden = !visible;
    if (!visible) this.release();
  }

  dispose() {
    this.release();
    this.element.remove();
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.pointerId !== null) return;
    e.preventDefault();
    this.pointerId = e.pointerId;
    this.element.setPointerCapture(e.pointerId);
    this.element.dataset.active = '';
    const r = this.element.getBoundingClientRect();
    this.cx = r.left + r.width / 2;
    this.cy = r.top + r.height / 2;
    this.move(e);
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerId === this.pointerId) this.move(e);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === this.pointerId) this.release();
  };

  private move(e: PointerEvent) {
    let dx = e.clientX - this.cx;
    let dy = e.clientY - this.cy;
    const dist = Math.hypot(dx, dy);
    if (dist > RANGE) {
      dx *= RANGE / dist;
      dy *= RANGE / dist;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const mag = Math.min(dist, RANGE) / RANGE;
    // Rescale past the dead zone so movement starts gently from zero.
    const k = mag < DEAD_ZONE ? 0 : (mag - DEAD_ZONE) / (1 - DEAD_ZONE) / (mag || 1);
    this.set((-dy / RANGE) * k, (dx / RANGE) * k);
  }

  private release() {
    this.pointerId = null;
    delete this.element.dataset.active;
    this.knob.style.transform = '';
    this.set(0, 0);
  }

  private set(forward: number, right: number) {
    if (forward === this._value[0] && right === this._value[1]) return;
    this._value = [forward, right];
    this.onChange(forward, right);
  }
}
