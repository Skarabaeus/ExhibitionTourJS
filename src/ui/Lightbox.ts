import type { Artwork } from '../data/schema';
import { isSafeHref } from '../data/schema';
import { LIGHTBOX_CSS } from './lightbox.css';
import { PanZoom } from './PanZoom';

const ICONS = {
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  fit: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  fullscreen: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
  external: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
};

export interface LightboxCallbacks {
  /** The visitor browsed to another artwork inside the lightbox. */
  onNavigate?: (artwork: Artwork, index: number) => void;
  onOpen?: (artwork: Artwork) => void;
  onClose?: (artwork: Artwork) => void;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, html = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (html) el.innerHTML = html;
  return el;
}

function isExternal(href: string) {
  try {
    return new URL(href, location.href).origin !== location.origin;
  } catch {
    return false;
  }
}

/**
 * Fullscreen artwork view built on a modal <dialog>: focus trap, Esc to close
 * and top-layer rendering come from the platform.
 *   ← / →   previous / next artwork      + / −  zoom      0  fit
 *   F       toggle browser fullscreen    Esc    close
 */
export class Lightbox {
  readonly dialog: HTMLDialogElement;
  private items: Artwork[] = [];
  private index = 0;
  private readonly stage: HTMLDivElement;
  private readonly img: HTMLImageElement;
  private readonly info: HTMLElement;
  private readonly prevBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly zoomLabel: HTMLSpanElement;
  private readonly fsBtn: HTMLButtonElement;
  private readonly panZoom: PanZoom;
  private returnFocus: HTMLElement | null = null;
  private loadToken = 0;
  private prevOverflow = '';

  constructor(
    parent: HTMLElement,
    private readonly cb: LightboxCallbacks = {},
  ) {
    const d = h('dialog', { class: 'et-lightbox', 'aria-label': 'Artwork details' });
    d.append(h('style', {}, LIGHTBOX_CSS));

    this.stage = h('div', { class: 'et-stage' });
    this.img = h('img', { alt: '', draggable: 'false', decoding: 'async' });
    this.prevBtn = h('button', { class: 'et-btn et-nav et-prev', type: 'button', 'aria-label': 'Previous artwork' }, ICONS.prev);
    this.nextBtn = h('button', { class: 'et-btn et-nav et-next', type: 'button', 'aria-label': 'Next artwork' }, ICONS.next);

    const toolbar = h('div', { class: 'et-toolbar', role: 'toolbar', 'aria-label': 'Zoom' });
    const zoomOut = h('button', { class: 'et-btn', type: 'button', 'aria-label': 'Zoom out' }, ICONS.minus);
    this.zoomLabel = h('span', { class: 'et-zoom-level', 'aria-live': 'polite' }, '100%');
    const zoomIn = h('button', { class: 'et-btn', type: 'button', 'aria-label': 'Zoom in' }, ICONS.plus);
    const fit = h('button', { class: 'et-btn', type: 'button', 'aria-label': 'Fit to screen' }, ICONS.fit);
    this.fsBtn = h('button', { class: 'et-btn', type: 'button', 'aria-label': 'Toggle fullscreen' }, ICONS.fullscreen);
    if (!document.fullscreenEnabled) this.fsBtn.classList.add('et-hidden');
    toolbar.append(zoomOut, this.zoomLabel, zoomIn, fit, this.fsBtn);

    this.stage.append(this.img, this.prevBtn, this.nextBtn, toolbar);

    const close = h('button', { class: 'et-btn et-close', type: 'button', 'aria-label': 'Close', autofocus: '' }, ICONS.close);
    this.info = h('aside', { class: 'et-info' });
    d.append(this.stage, this.info, close);
    parent.append(d);
    this.dialog = d;

    this.panZoom = new PanZoom(this.stage, this.img, {
      onBackgroundTap: () => this.close(),
      onSwipe: (dir) => (dir < 0 ? this.next() : this.prev()),
      onChange: (s) => (this.zoomLabel.textContent = `${Math.round(s * 100)}%`),
    });

    close.addEventListener('click', () => this.close());
    this.prevBtn.addEventListener('click', () => this.prev());
    this.nextBtn.addEventListener('click', () => this.next());
    zoomIn.addEventListener('click', () => this.panZoom.zoomBy(1.6, undefined, undefined, true));
    zoomOut.addEventListener('click', () => this.panZoom.zoomBy(1 / 1.6, undefined, undefined, true));
    fit.addEventListener('click', () => this.panZoom.reset(true));
    this.fsBtn.addEventListener('click', () => this.toggleFullscreen());
    d.addEventListener('keydown', this.onKeyDown);
    d.addEventListener('close', this.onClosed);
  }

  get isOpen() {
    return this.dialog.open;
  }

  /** Items in browse order (usually the tour order). */
  setItems(items: Artwork[]) {
    this.items = items;
  }

  open(id: string) {
    const i = this.items.findIndex((a) => a.id === id);
    if (i < 0) return;
    if (!this.dialog.open) {
      this.returnFocus = (this.root().activeElement ?? document.activeElement) as HTMLElement | null;
      this.prevOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
      this.dialog.showModal();
    }
    this.show(i);
    this.cb.onOpen?.(this.items[i]);
  }

  close() {
    if (this.dialog.open) this.dialog.close();
  }

  next() {
    if (this.index < this.items.length - 1) this.show(this.index + 1, true);
  }

  prev() {
    if (this.index > 0) this.show(this.index - 1, true);
  }

  dispose() {
    this.close();
    this.panZoom.dispose();
    this.dialog.remove();
  }

  private show(i: number, navigated = false) {
    this.index = i;
    const art = this.items[i];
    this.panZoom.reset();
    this.prevBtn.disabled = i === 0;
    this.nextBtn.disabled = i === this.items.length - 1;
    this.renderImage(art);
    this.renderInfo(art, i);
    this.info.scrollTop = 0;
    if (navigated) this.cb.onNavigate?.(art, i);
  }

  /** Show the (already cached) wall texture at once, swap in fullSrc when it arrives. */
  private renderImage(art: Artwork) {
    const token = ++this.loadToken;
    this.img.alt = art.alt ?? [art.title, art.artist].filter(Boolean).join(', ');
    this.img.src = art.src;
    if (!art.fullSrc || art.fullSrc === art.src) {
      this.img.classList.remove('et-loading');
      return;
    }
    this.img.classList.add('et-loading');
    const full = new Image();
    full.decoding = 'async';
    full.src = art.fullSrc;
    full
      .decode()
      .then(() => {
        if (token === this.loadToken) this.img.src = full.src;
      })
      .catch(() => console.warn(`[exhibition-tour] failed to load ${art.fullSrc}`))
      .finally(() => {
        if (token === this.loadToken) this.img.classList.remove('et-loading');
      });
  }

  private renderInfo(art: Artwork, i: number) {
    const info = this.info;
    info.replaceChildren();

    if (this.items.length > 1) info.append(h('div', { class: 'et-counter' }, `${i + 1} / ${this.items.length}`));

    const head = h('header');
    const title = h('h2');
    title.textContent = art.title ?? art.id;
    head.append(title);
    const metaText = [art.artist, art.year].filter(Boolean).join(', ');
    if (metaText) {
      const meta = h('p', { class: 'et-meta' });
      meta.textContent = metaText;
      head.append(meta);
    }
    info.append(head);

    if (art.details.length) {
      const dl = h('dl', { class: 'et-details' });
      for (const { label, value } of art.details) {
        const dt = h('dt');
        dt.textContent = label;
        const dd = h('dd');
        dd.textContent = value;
        dl.append(dt, dd);
      }
      info.append(dl);
    }

    if (art.descriptionHtml || art.description) {
      const desc = h('div', { class: 'et-desc' });
      if (art.descriptionHtml) {
        desc.innerHTML = art.descriptionHtml; // trusted by contract, see schema
      } else {
        for (const para of art.description!.split(/\n\s*\n/)) {
          const p = h('p');
          p.textContent = para.trim();
          desc.append(p);
        }
      }
      info.append(desc);
    }

    const links = art.links.filter((l) => isSafeHref(l.href));
    if (links.length) {
      const ul = h('ul', { class: 'et-links' });
      for (const l of links) {
        const a = h('a', { href: l.href });
        a.textContent = l.label;
        if (isExternal(l.href)) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.insertAdjacentHTML('beforeend', ICONS.external);
          a.setAttribute('aria-label', `${l.label} (opens in a new tab)`);
        }
        const li = h('li');
        li.append(a);
        ul.append(li);
      }
      info.append(ul);
    }
  }

  /** Document or shadow root: activeElement/fullscreenElement are retargeted per root. */
  private root(): Document | ShadowRoot {
    return this.dialog.getRootNode() as Document | ShadowRoot;
  }

  private toggleFullscreen() {
    if (this.root().fullscreenElement === this.dialog) void document.exitFullscreen();
    else void this.dialog.requestFullscreen().catch(() => {});
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as HTMLElement).closest('a')) return;
    switch (e.key) {
      case 'ArrowLeft': this.prev(); break;
      case 'ArrowRight': this.next(); break;
      case '+': case '=': this.panZoom.zoomBy(1.6, undefined, undefined, true); break;
      case '-': case '_': this.panZoom.zoomBy(1 / 1.6, undefined, undefined, true); break;
      case '0': this.panZoom.reset(true); break;
      case 'f': case 'F': this.toggleFullscreen(); break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  private onClosed = () => {
    if (this.root().fullscreenElement === this.dialog) void document.exitFullscreen();
    document.documentElement.style.overflow = this.prevOverflow;
    this.panZoom.reset();
    const art = this.items[this.index];
    this.returnFocus?.focus({ preventScroll: true });
    this.returnFocus = null;
    if (art) this.cb.onClose?.(art);
  };
}
