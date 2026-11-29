import type { Room } from '../data/schema';
import { lFloorPlan } from '../data/floorplan';
import { MINIMAP_CSS } from './minimap.css';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Margin (m) around the floor plan, so the marker never gets clipped at a wall. */
const PAD = 0.6;
/** Half-angle of the view cone. */
const CONE = (35 * Math.PI) / 180;
/** Width of the level buttons column plus its gap, in px (see .et-map-level). */
const LEVEL_COLUMN = 26 + 6;

export interface MinimapArtwork {
  id: string;
  label: string;
  /** Frame ends on the floor plane as [x, z]. */
  a: [number, number];
  b: [number, number];
  /** Wall label beside the artwork, if any. */
  wallLabel?: { a: [number, number]; b: [number, number] };
}

export interface MinimapPlan {
  room: Room;
  title: string;
  artworks: MinimapArtwork[];
}

export interface MinimapOptions {
  /** Pixel size of the plan's longer side. Default 160. */
  size?: number;
  /** Start collapsed to just the header. Default false. */
  collapsed?: boolean;
  onSelect?: (artworkId: string) => void;
  /** A level button was pressed. */
  onLevel?: (index: number) => void;
}

export interface MinimapLevel {
  label: string;
  title: string;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

function circlePath(r: number) {
  return `M ${-r} 0 A ${r} ${r} 0 1 0 ${r} 0 A ${r} ${r} 0 1 0 ${-r} 0 Z`;
}

/** Floor outline as an SVG path in world xz (north = −z = up). Holes use even-odd fill. */
export function floorPath(room: Room): string {
  switch (room.shape) {
    case 'circle':
      return circlePath(room.radius!);
    case 'ring':
      return `${circlePath(room.radius!)} ${circlePath(room.innerRadius!)}`;
    case 'L': {
      const { outline } = lFloorPlan(room.width, room.depth, room.notch!);
      return `M ${outline.map(([x, z]) => `${x} ${z}`).join(' L ')} Z`;
    }
    default: {
      const hw = room.width / 2;
      const hd = room.depth / 2;
      return `M ${-hw} ${-hd} H ${hw} V ${hd} H ${-hw} Z`;
    }
  }
}

/**
 * Top-down floor plan overlay: the room outline, the artworks on its walls
 * (click one to walk there) and where the visitor stands and looks.
 */
export class Minimap {
  readonly element: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly levels: HTMLDivElement;
  private readonly plan: SVGSVGElement;
  private readonly title: HTMLSpanElement;
  private readonly toggle: HTMLButtonElement;
  private readonly floor: SVGPathElement;
  private readonly arts: SVGGElement;
  private readonly you: SVGGElement;
  private readonly size: number;
  private marks = new Map<string, SVGGElement>();
  private levelButtons: HTMLButtonElement[] = [];
  private current: string | null = null;
  private last = { x: NaN, z: NaN, yaw: NaN };

  constructor(
    parent: HTMLElement,
    private readonly opts: MinimapOptions = {},
  ) {
    this.size = opts.size ?? 160;
    const root = parent.getRootNode() as Document | ShadowRoot;
    const styleHost = root instanceof ShadowRoot ? root : document.head;
    if (!styleHost.querySelector('style[data-et-map]')) {
      const style = document.createElement('style');
      style.dataset.etMap = '';
      style.textContent = MINIMAP_CSS;
      styleHost.append(style);
    }
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';

    this.element = document.createElement('div');
    this.element.className = 'et-map';
    this.element.setAttribute('part', 'map');
    this.element.hidden = true;

    const head = document.createElement('div');
    head.className = 'et-map-head';
    this.title = document.createElement('span');
    this.title.className = 'et-map-title';
    this.toggle = document.createElement('button');
    this.toggle.className = 'et-map-toggle';
    this.toggle.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>';
    this.toggle.addEventListener('click', () => this.setCollapsed(!this.collapsed));
    head.append(this.title, this.toggle);

    this.plan = svg('svg', { class: 'et-map-plan', role: 'group' });
    this.floor = svg('path', { class: 'et-map-floor' });
    this.arts = svg('g');
    this.you = svg('g', { class: 'et-map-you', 'aria-hidden': 'true' });
    this.plan.append(this.floor, this.arts, this.you);

    this.levels = document.createElement('div');
    this.levels.className = 'et-map-levels';
    this.levels.setAttribute('role', 'group');
    this.levels.setAttribute('aria-label', 'Levels');
    this.body = document.createElement('div');
    this.body.className = 'et-map-body';
    this.body.append(this.levels, this.plan);

    this.element.append(head, this.body);
    parent.append(this.element);
    this.setCollapsed(opts.collapsed ?? false);
  }

  get collapsed() {
    return this.element.classList.contains('et-collapsed');
  }

  setCollapsed(collapsed: boolean) {
    this.element.classList.toggle('et-collapsed', collapsed);
    this.toggle.setAttribute('aria-expanded', String(!collapsed));
    this.toggle.setAttribute('aria-label', collapsed ? 'Show map' : 'Hide map');
  }

  setPlan({ room, title, artworks }: MinimapPlan) {
    const w = room.width + 2 * PAD;
    const d = room.depth + 2 * PAD;
    const scale = this.size / Math.max(w, d); // px per meter
    this.plan.setAttribute('viewBox', `${-w / 2} ${-d / 2} ${w} ${d}`);
    this.plan.setAttribute('width', String(Math.round(w * scale)));
    this.plan.setAttribute('height', String(Math.round(d * scale)));
    this.plan.setAttribute('aria-label', `Floor plan${title ? ` of ${title}` : ''}`);
    this.title.textContent = title || 'Map';
    this.floor.setAttribute('d', floorPath(room));

    // Marker in px, converted to meters so it keeps its size in any room.
    const px = 1 / scale;
    const len = 24 * px;
    const cone = `M 0 0 L ${-Math.sin(CONE) * len} ${-Math.cos(CONE) * len} A ${len} ${len} 0 0 1 ${Math.sin(CONE) * len} ${-Math.cos(CONE) * len} Z`;
    this.you.replaceChildren(svg('path', { class: 'et-cone', d: cone }), svg('circle', { class: 'et-dot', r: 4.5 * px }));

    this.marks.clear();
    this.arts.replaceChildren(
      ...artworks.map((art) => {
        const g = svg('g', { class: 'et-map-art', tabindex: 0, role: 'button', 'aria-label': `Walk to ${art.label}` });
        const ends = { x1: art.a[0], y1: art.a[1], x2: art.b[0], y2: art.b[1] };
        const tip = svg('title');
        tip.textContent = art.label;
        g.append(tip, svg('line', { ...ends, class: 'et-hit' }), svg('line', { ...ends, class: 'et-mark' }));
        if (art.wallLabel) {
          const { a, b } = art.wallLabel;
          g.append(svg('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'et-label' }));
        }
        g.addEventListener('click', () => this.opts.onSelect?.(art.id));
        g.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          this.opts.onSelect?.(art.id);
        });
        this.marks.set(art.id, g);
        return g;
      }),
    );
    const current = this.current;
    this.current = null;
    this.setCurrent(current);
    this.last = { x: NaN, z: NaN, yaw: NaN };
    this.element.hidden = false;
    this.fitHeader();
  }

  /** Level buttons (shown from two levels up), bottom level first. */
  setLevels(levels: readonly MinimapLevel[]) {
    this.levelButtons = levels.map((level, i) => {
      const btn = document.createElement('button');
      btn.className = 'et-map-level';
      btn.textContent = level.label;
      const name = level.title || `Level ${level.label}`;
      btn.title = name;
      btn.setAttribute('aria-label', `Go to ${name}`);
      btn.addEventListener('click', () => this.opts.onLevel?.(i));
      return btn;
    });
    // Top floor at the top, like a lift panel.
    this.levels.replaceChildren(...[...this.levelButtons].reverse());
    this.levels.hidden = levels.length < 2;
    this.fitHeader();
  }

  setLevel(index: number) {
    this.levelButtons.forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === index)));
  }

  /** Long titles ellipsize instead of widening the panel. */
  private fitHeader() {
    const planW = Number(this.plan.getAttribute('width')) || 0;
    const levelsW = this.levels.hidden ? 0 : LEVEL_COLUMN;
    this.title.parentElement!.style.width = `${planW + levelsW}px`;
  }

  /** Highlights the artwork the visitor is at or walking to. */
  setCurrent(id: string | null) {
    if (id === this.current) return;
    if (this.current) this.marks.get(this.current)?.classList.remove('et-current');
    this.current = id;
    if (id) this.marks.get(id)?.classList.add('et-current');
  }

  /** Visitor position on the floor and yaw (0 = looking north / −z). */
  setPose(x: number, z: number, yaw: number) {
    const l = this.last;
    if (Math.abs(l.x - x) < 1e-3 && Math.abs(l.z - z) < 1e-3 && Math.abs(l.yaw - yaw) < 1e-3) return;
    this.last = { x, z, yaw };
    this.you.setAttribute('transform', `translate(${x} ${z}) rotate(${(-yaw * 180) / Math.PI})`);
  }

  dispose() {
    this.element.remove();
  }
}
