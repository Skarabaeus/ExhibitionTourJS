import { ExhibitionTour, type ModeChangeDetail, type NavigationMode, type StopChangeDetail } from './ExhibitionTour';
import { normalizeExhibition, type ExhibitionInput } from './data/schema';
import { Lightbox } from './ui/Lightbox';

const STYLE = /* css */ `
:host {
  display: block; position: relative; overflow: hidden;
  height: var(--et-height, 70vh); min-height: 320px;
  background: var(--et-background, #151515); color: var(--et-ui-fg, #eee);
  font: 14px/1.4 var(--et-font, system-ui, sans-serif);
}
:host([hidden]) { display: none; }
[hidden] { display: none !important; }
:host(:fullscreen) { height: 100vh; }
.stage { position: absolute; inset: 0; }
.status {
  position: absolute; inset: 0; display: grid; place-items: center; padding: 24px;
  text-align: center; color: color-mix(in srgb, currentColor 70%, transparent);
}
.status[data-error] { color: #f6a5a5; }
.panel {
  position: absolute; background: var(--et-ui-bg, rgb(0 0 0 / 0.55)); border-radius: 10px;
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
}
.label {
  left: 12px; bottom: 12px; padding: 10px 14px; max-width: min(360px, calc(100% - 24px - 230px));
  transition: opacity 0.25s; pointer-events: none;
}
.label.hidden { opacity: 0; }
.label h2 { margin: 0; font-size: 15px; font-weight: 600; }
.label .meta { opacity: 0.75; margin-top: 2px; }
.label .hint { margin-top: 6px; font-size: 12px; opacity: 0.6; }
.controls { right: 12px; bottom: 12px; display: flex; align-items: center; gap: 2px; padding: 5px; }
button {
  all: unset; cursor: pointer; padding: 6px 10px; border-radius: 6px; color: inherit;
  font: 500 14px/1 var(--et-font, system-ui, sans-serif);
}
button:hover:not(:disabled) { background: rgb(255 255 255 / 0.12); }
button:focus-visible { outline: 2px solid var(--et-focus, #9cf); }
button:disabled { opacity: 0.35; cursor: default; }
button svg { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 1.8; vertical-align: -3px; }
.count { min-width: 64px; text-align: center; font-variant-numeric: tabular-nums; opacity: 0.85; }
.sep { width: 1px; height: 18px; background: rgb(255 255 255 / 0.2); margin: 0 4px; }
:host([controls='none']) .panel { display: none; }
:host([controls='minimal']) .mode, :host([controls='minimal']) .sep { display: none; }
@media (max-width: 560px) {
  .label { max-width: calc(100% - 24px); bottom: 64px; }
  .count { min-width: 48px; }
}

/* Fallback without WebGL: server-rendered light DOM, or a generated grid. */
.fallback { position: absolute; inset: 0; overflow: auto; padding: 16px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 16px; }
.grid button { display: block; padding: 0; border-radius: 4px; }
.grid img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 4px; }
.grid span { display: block; padding: 6px 2px; font-size: 13px; }
`;

const FULLSCREEN_ICON = '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * <exhibition-tour src="/exhibition.json"></exhibition-tour>
 *
 * Data (first match wins): the `data` property, a child
 * <script type="application/json">, or the `src` attribute.
 *
 * Attributes:
 *   src           URL of the exhibition JSON
 *   mode          "guided" (default) | "free"
 *   controls      "full" (default) | "minimal" | "none"
 *   lightbox      "false" to disable the built-in detail view
 *   wheel         "focus" (default) | "always" | "never"
 *   map           "true" (default) | "collapsed" | "false"; starts collapsed on narrow screens
 *   joystick      "true" | "false"; thumbstick for free walking, default on touch screens
 *   loading       "lazy" (default, starts when scrolled near) | "eager"
 *
 * Any other light-DOM content (e.g. a server-rendered list of the works) is
 * hidden once the 3D view runs, and shown as the fallback when WebGL is missing.
 *
 * Events bubble from the element: artwork-click, stop-change, stop-arrive,
 * mode-change, level-change, lightbox-open, lightbox-close, and `ready` once loaded.
 *
 * Styling: CSS custom properties (--et-height, --et-background, --et-ui-bg,
 * --et-ui-fg, --et-font, --et-focus, --et-lightbox-*, --et-map-*), and
 * ::part(label), ::part(controls), ::part(map).
 */
export class ExhibitionTourElement extends HTMLElement {
  static observedAttributes = ['src', 'mode'];

  private shadow: ShadowRoot;
  private stage: HTMLDivElement;
  private status: HTMLDivElement;
  private ui: {
    label: HTMLElement; title: HTMLElement; meta: HTMLElement;
    prev: HTMLButtonElement; next: HTMLButtonElement; count: HTMLElement;
    mode: HTMLButtonElement; fullscreen: HTMLButtonElement;
  };
  private _tour: ExhibitionTour | null = null;
  private fallbackLightbox: Lightbox | null = null;
  private _data: ExhibitionInput | null = null;
  private observer: IntersectionObserver | null = null;
  private started = false;
  private loadToken = 0;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });
    this.shadow.innerHTML = `
      <style>${STYLE}</style>
      <div class="stage"></div>
      <div class="status" role="status">Loading exhibition…</div>
      <div class="panel label hidden" part="label" aria-live="polite">
        <h2></h2><div class="meta"></div>
        <div class="hint">Click the picture or press Enter for details</div>
      </div>
      <div class="panel controls" part="controls" hidden>
        <button class="prev" aria-label="Previous artwork">←</button>
        <span class="count"></span>
        <button class="next" aria-label="Next artwork">→</button>
        <span class="sep"></span>
        <button class="mode" aria-pressed="false">Free walk</button>
        <button class="fullscreen" aria-label="Fullscreen">${FULLSCREEN_ICON}</button>
      </div>`;
    const q = <T extends Element>(sel: string) => this.shadow.querySelector(sel) as T;
    this.stage = q('.stage');
    this.status = q('.status');
    this.ui = {
      label: q('.label'), title: q('.label h2'), meta: q('.label .meta'),
      prev: q('.prev'), next: q('.next'), count: q('.count'),
      mode: q('.mode'), fullscreen: q('.fullscreen'),
    };
    if (!document.fullscreenEnabled) this.ui.fullscreen.hidden = true;

    this.ui.prev.addEventListener('click', () => this._tour?.prev());
    this.ui.next.addEventListener('click', () => this._tour?.next());
    this.ui.mode.addEventListener('click', () => this._tour?.setMode(this._tour.mode === 'free' ? 'guided' : 'free'));
    this.ui.fullscreen.addEventListener('click', () => {
      if (document.fullscreenElement === this) void document.exitFullscreen();
      else void this.requestFullscreen().catch(() => {});
    });

    this.addEventListener('stop-change', this.onStopChange);
    this.addEventListener('stop-arrive', this.onStopArrive);
    this.addEventListener('mode-change', this.onModeChange);
  }

  /* ---------------- public API ---------------- */

  /** The underlying ExhibitionTour (null until started, or in fallback mode). */
  get tour() {
    return this._tour;
  }

  get data(): ExhibitionInput | null {
    return this._data;
  }

  set data(value: ExhibitionInput | null) {
    this._data = value;
    if (this.started) void this.reload();
  }

  next() { this._tour?.next(); }
  prev() { this._tour?.prev(); }
  goToArtwork(id: string) { void this._tour?.goToArtwork(id); }
  /** Level index (0 = bottom) or id. */
  goToLevel(level: number | string) { void this._tour?.goToLevel(level); }
  openArtwork(id: string) {
    if (this._tour) this._tour.openArtwork(id);
    else this.fallbackLightbox?.open(id);
  }
  setMode(mode: NavigationMode) { this._tour?.setMode(mode); }

  /* ---------------- lifecycle ---------------- */

  connectedCallback() {
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    if (this.started) return;
    if (this.getAttribute('loading') === 'eager' || !('IntersectionObserver' in window)) {
      this.start();
      return;
    }
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) this.start();
      },
      { rootMargin: '300px' },
    );
    this.observer.observe(this);
  }

  disconnectedCallback() {
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.observer?.disconnect();
    this.observer = null;
    // Astro view transitions / framework re-renders may move the element:
    // tear down on the next tick only if it really left the document.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.teardown();
      this.started = false;
    });
  }

  attributeChangedCallback(name: string, oldValue: string | null, value: string | null) {
    if (!this.started || oldValue === value) return;
    if (name === 'src' && !this._data) void this.reload();
    if (name === 'mode' && (value === 'guided' || value === 'free')) this._tour?.setMode(value);
  }

  /* ---------------- internals ---------------- */

  private start() {
    if (this.started) return;
    this.started = true;
    this.observer?.disconnect();
    this.observer = null;
    void this.reload();
  }

  private teardown() {
    this._tour?.dispose();
    this._tour = null;
    this.fallbackLightbox?.dispose();
    this.fallbackLightbox = null;
    this.stage.replaceChildren();
    this.shadow.querySelector('.fallback')?.remove();
  }

  private async resolveData(): Promise<ExhibitionInput> {
    if (this._data) return this._data;
    const inline = this.querySelector(':scope > script[type="application/json"]');
    if (inline?.textContent?.trim()) return JSON.parse(inline.textContent);
    const src = this.getAttribute('src');
    if (!src) throw new Error('No exhibition data: set the `src` attribute, a JSON <script> child or the `data` property.');
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Failed to load ${src} (${res.status})`);
    return res.json();
  }

  private async reload() {
    const token = ++this.loadToken;
    this.teardown();
    this.setStatus('Loading exhibition…');
    this.shadow.querySelector<HTMLElement>('.controls')!.hidden = true;
    this.ui.label.classList.add('hidden');

    try {
      const data = await this.resolveData();
      if (token !== this.loadToken) return;

      if (!webglAvailable()) {
        this.renderFallback(data);
        return;
      }

      const mode = this.getAttribute('mode') === 'free' ? 'free' : 'guided';
      const map = this.getAttribute('map');
      const joystick = this.getAttribute('joystick');
      const tour = new ExhibitionTour(this.stage, {
        mode,
        lightbox: this.getAttribute('lightbox') !== 'false',
        wheel: (this.getAttribute('wheel') as 'always' | 'focus' | 'never' | null) ?? 'focus',
        map: map === 'false' ? false : { collapsed: map === 'collapsed' || matchMedia('(max-width: 560px)').matches },
        joystick: joystick === null ? undefined : joystick !== 'false',
      });
      this._tour = tour;
      this.applyTouchAction();
      await tour.load(data);
      if (token !== this.loadToken) return;

      this.setStatus(null);
      this.shadow.querySelector<HTMLElement>('.controls')!.hidden = false;
      this.updateModeButton(tour.mode);
      this.dispatchEvent(new CustomEvent('ready', { detail: { tour } }));
    } catch (err) {
      if (token !== this.loadToken) return;
      console.error('[exhibition-tour]', err);
      this.teardown();
      this.setStatus(err instanceof Error ? err.message : String(err), true);
    }
  }

  private setStatus(text: string | null, error = false) {
    this.status.hidden = text === null;
    this.status.textContent = text ?? '';
    this.status.toggleAttribute('data-error', error);
  }

  /** No WebGL: show light-DOM content if there is any, else a grid with the lightbox. */
  private renderFallback(input: ExhibitionInput) {
    this.setStatus(null);
    const wrap = document.createElement('div');
    wrap.className = 'fallback';
    const hasLightDom = [...this.children].some((c) => !(c instanceof HTMLScriptElement));
    if (hasLightDom) {
      wrap.append(document.createElement('slot'));
    } else {
      const ex = normalizeExhibition(input);
      const items = ex.tour.map((id) => ex.artworks.find((a) => a.id === id)!);
      this.fallbackLightbox = new Lightbox(this.stage);
      this.fallbackLightbox.setItems(items);
      const grid = document.createElement('div');
      grid.className = 'grid';
      for (const art of items) {
        const btn = document.createElement('button');
        const img = document.createElement('img');
        img.src = art.src;
        img.alt = art.alt ?? [art.title, art.artist].filter(Boolean).join(', ');
        img.loading = 'lazy';
        const caption = document.createElement('span');
        caption.textContent = art.title ?? art.id;
        btn.append(img, caption);
        btn.addEventListener('click', () => this.fallbackLightbox?.open(art.id));
        grid.append(btn);
      }
      wrap.append(grid);
    }
    this.shadow.append(wrap);
  }

  /** Embedded: let vertical swipes scroll the page. Fullscreen: we take all gestures. */
  private applyTouchAction() {
    const canvas = this._tour?.renderer.domElement;
    if (canvas) canvas.style.touchAction = document.fullscreenElement === this ? 'none' : 'pan-y';
  }

  private onFullscreenChange = () => this.applyTouchAction();

  private onStopChange = (e: Event) => {
    const { index, total, artwork, level, levels } = (e as CustomEvent<StopChangeDetail>).detail;
    const start = levels > 1 ? `Level ${this._tour?.levels[level]?.label ?? level + 1}` : 'Entrance';
    this.ui.count.textContent = index === 0 ? start : `${index} / ${total - 1}`;
    this.ui.prev.disabled = index === 0 && level === 0;
    this.ui.next.disabled = index === total - 1 && level === levels - 1;
    this.ui.label.classList.add('hidden');
    if (artwork) {
      this.ui.title.textContent = artwork.title ?? artwork.id;
      this.ui.meta.textContent = [artwork.artist, artwork.year].filter(Boolean).join(', ');
    }
  };

  private onStopArrive = (e: Event) => {
    const { artwork } = (e as CustomEvent<StopChangeDetail>).detail;
    this.ui.label.classList.toggle('hidden', !artwork || this._tour?.mode === 'free');
  };

  private onModeChange = (e: Event) => {
    const { mode } = (e as CustomEvent<ModeChangeDetail>).detail;
    this.updateModeButton(mode);
    if (mode === 'free') this.ui.label.classList.add('hidden');
  };

  private updateModeButton(mode: NavigationMode) {
    this.ui.mode.setAttribute('aria-pressed', String(mode === 'free'));
    this.ui.mode.textContent = mode === 'free' ? 'Guided tour' : 'Free walk';
  }
}

export function defineExhibitionTour(tagName = 'exhibition-tour') {
  if (!customElements.get(tagName)) customElements.define(tagName, ExhibitionTourElement);
}

defineExhibitionTour();

declare global {
  interface HTMLElementTagNameMap {
    'exhibition-tour': ExhibitionTourElement;
  }
}
