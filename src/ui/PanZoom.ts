export interface PanZoomCallbacks {
  /** Tap/click that didn't hit the image while not zoomed (e.g. close). */
  onBackgroundTap?: () => void;
  /** Horizontal swipe while not zoomed: -1 = next, +1 = previous. */
  onSwipe?: (direction: -1 | 1) => void;
  onChange?: (scale: number) => void;
}

const DOUBLE_TAP_MS = 300;
const TAP_SLOP = 8;

/**
 * Pan & zoom for an <img> centered in a stage element.
 * Wheel / trackpad pinch, two-finger pinch, drag to pan, double-click/tap to toggle.
 * The image is laid out by CSS at its "fit" size; we only apply a transform on top.
 */
export class PanZoom {
  scale = 1;
  private tx = 0;
  private ty = 0;
  private readonly maxScale = 8;
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture:
    | { kind: 'pan'; lastX: number; lastY: number; startX: number; startY: number; t: number; onImage: boolean; moved: boolean }
    | { kind: 'pinch'; dist0: number; scale0: number; midX: number; midY: number }
    | null = null;
  private lastTap = { t: 0, x: 0, y: 0 };

  constructor(
    private readonly stage: HTMLElement,
    private readonly img: HTMLImageElement,
    private readonly cb: PanZoomCallbacks = {},
  ) {
    stage.addEventListener('pointerdown', this.onDown);
    stage.addEventListener('pointermove', this.onMove);
    stage.addEventListener('pointerup', this.onUp);
    stage.addEventListener('pointercancel', this.onCancel);
    stage.addEventListener('wheel', this.onWheel, { passive: false });
  }

  reset(animate = false) {
    this.set(1, 0, 0, animate);
  }

  /** Zoom by a factor around a client point (defaults to the stage center). */
  zoomBy(factor: number, clientX?: number, clientY?: number, animate = false) {
    const r = this.stage.getBoundingClientRect();
    const qx = (clientX ?? r.left + r.width / 2) - (r.left + r.width / 2);
    const qy = (clientY ?? r.top + r.height / 2) - (r.top + r.height / 2);
    const s1 = Math.min(this.maxScale, Math.max(1, this.scale * factor));
    const k = s1 / this.scale;
    // Keep the point under the cursor fixed: t' = q - (q - t) * s'/s
    this.set(s1, qx - (qx - this.tx) * k, qy - (qy - this.ty) * k, animate);
  }

  dispose() {
    const s = this.stage;
    s.removeEventListener('pointerdown', this.onDown);
    s.removeEventListener('pointermove', this.onMove);
    s.removeEventListener('pointerup', this.onUp);
    s.removeEventListener('pointercancel', this.onCancel);
    s.removeEventListener('wheel', this.onWheel);
  }

  private set(scale: number, tx: number, ty: number, animate: boolean) {
    this.scale = scale;
    // Clamp so the image can't be dragged out of view.
    const r = this.stage.getBoundingClientRect();
    const maxX = Math.max(0, (this.img.offsetWidth * scale - r.width) / 2);
    const maxY = Math.max(0, (this.img.offsetHeight * scale - r.height) / 2);
    this.tx = Math.min(maxX, Math.max(-maxX, tx));
    this.ty = Math.min(maxY, Math.max(-maxY, ty));
    this.img.classList.toggle('et-animate', animate);
    this.img.style.transform = `translate(-50%, -50%) translate(${this.tx}px, ${this.ty}px) scale(${scale})`;
    this.stage.classList.toggle('et-zoomed', scale > 1.001);
    this.cb.onChange?.(scale);
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement).closest('button, a')) return;
    this.stage.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.gesture = {
        kind: 'pan', lastX: e.clientX, lastY: e.clientY, startX: e.clientX, startY: e.clientY,
        t: performance.now(), onImage: e.target === this.img, moved: false,
      };
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.gesture = {
        kind: 'pinch', dist0: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale0: this.scale,
        midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2,
      };
    }
  };

  private onMove = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
      // pan with the fingers' midpoint, then zoom around it
      this.set(this.scale, this.tx + midX - g.midX, this.ty + midY - g.midY, false);
      g.midX = midX;
      g.midY = midY;
      const target = (g.scale0 * Math.hypot(a.x - b.x, a.y - b.y)) / g.dist0;
      this.zoomBy(target / this.scale, midX, midY);
    } else if (g.kind === 'pan') {
      const dx = e.clientX - g.lastX, dy = e.clientY - g.lastY;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) > TAP_SLOP) g.moved = true;
      if (this.scale > 1) this.set(this.scale, this.tx + dx, this.ty + dy, false);
    }
  };

  private onUp = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return;
    const g = this.gesture;
    if (this.pointers.size > 0) {
      // pinch → one finger left: continue as a pan from here
      const [p] = [...this.pointers.values()];
      this.gesture = { kind: 'pan', lastX: p.x, lastY: p.y, startX: p.x, startY: p.y, t: 0, onImage: true, moved: true };
      return;
    }
    this.gesture = null;
    if (!g || g.kind !== 'pan') return;

    const now = performance.now();
    const dx = e.clientX - g.startX, dy = e.clientY - g.startY;

    if (g.moved) {
      if (this.scale <= 1.001 && now - g.t < 400 && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) {
        this.cb.onSwipe?.(dx < 0 ? -1 : 1);
      }
      return;
    }

    // a tap / click
    const isDouble = now - this.lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - this.lastTap.x, e.clientY - this.lastTap.y) < 30;
    this.lastTap = { t: isDouble ? 0 : now, x: e.clientX, y: e.clientY };
    if (isDouble && g.onImage) {
      if (this.scale > 1.001) this.reset(true);
      else this.zoomBy(2.5, e.clientX, e.clientY, true);
    } else if (!g.onImage && this.scale <= 1.001) {
      this.cb.onBackgroundTap?.();
    }
  };

  private onCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) this.gesture = null;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    // ctrlKey = trackpad pinch (small deltas); plain wheel = mouse (larger deltas)
    const k = e.ctrlKey ? 0.01 : 0.0015;
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    this.zoomBy(Math.exp(-delta * k), e.clientX, e.clientY);
  };
}
