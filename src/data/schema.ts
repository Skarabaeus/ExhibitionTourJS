import { lFloorPlan, type Corner, type Notch } from './floorplan';

export type { Corner, Notch } from './floorplan';
export type RectWallId = 'north' | 'south' | 'east' | 'west';
/** Wall id; which ids exist depends on the room shape. */
export type WallId = RectWallId | (string & {});
export type RoomShapeId = 'rect' | 'L' | 'circle' | 'ring';
export type FramePresetId = 'oak' | 'walnut' | 'black' | 'gold' | 'white' | 'none';
export type FrameProfileId = 'flat' | 'classic' | 'box';

export interface FrameInput {
  preset?: FramePresetId;
  profile?: FrameProfileId;
  /** Face width of the moulding in meters. */
  width?: number;
  /** Depth of the moulding (distance from wall) in meters. */
  depth?: number;
}

export interface PassepartoutInput {
  /** Border width in meters; a single number or per-side values. */
  width?: number | { top: number; right: number; bottom: number; left: number };
  color?: string;
  /** Visible bevelled cut-core around the image. */
  bevel?: boolean;
}

export interface LinkInput {
  label: string;
  href: string;
}

export interface ArtworkInput {
  id: string;
  src: string;
  fullSrc?: string;
  /** Image size in meters. If h is omitted it is derived from the image aspect ratio. */
  size: { w: number; h?: number };
  wall: WallId;
  /** Horizontal offset from the wall's center in meters; positive = right when facing the wall. */
  position?: number;
  /** Height of the artwork's center above the floor in meters. */
  height?: number;
  frame?: FrameInput;
  passepartout?: PassepartoutInput;
  title?: string;
  artist?: string;
  year?: string;
  /** Plain text. Blank lines start new paragraphs. */
  description?: string;
  /**
   * Trusted HTML, used instead of `description` when set (e.g. Markdown rendered
   * at build time by Astro). Never put unsanitized user input here.
   */
  descriptionHtml?: string;
  /** Extra facts shown as a list, e.g. Medium, Dimensions, Price. */
  details?: DetailInput[];
  /** Alt text for the image. Defaults to "title, artist". */
  alt?: string;
  links?: LinkInput[];
}

export interface DetailInput {
  label: string;
  value: string;
}

export interface RoomInput {
  /**
   * Floor plan. Default: 'rect' (walls north, south, east, west).
   * 'L': the width × depth box with `notch` cut out of one corner; adds walls
   * `inner-<ns>` and `inner-<ew>` named after the notch corner (e.g. inner-north, inner-east).
   * 'circle': a round room of `radius`, one wall called `wall`.
   * 'ring': a corridor between `radius` and a central column of `innerRadius`; walls `outer` and `inner`.
   * On curved walls `position` is measured along the wall from its north point.
   */
  shape?: RoomShapeId;
  /** Overall size along x (east-west), in meters. */
  width?: number;
  /** Overall size along z (north-south), in meters. */
  depth?: number;
  /** For 'circle' and 'ring': outer radius in meters. Default 8 (circle), 10 (ring). */
  radius?: number;
  /** For 'ring': radius of the central column. Default: radius − 4. */
  innerRadius?: number;
  /** For shape 'L': the cut-out corner. Defaults to half the width and depth, north-east. */
  notch?: { width?: number; depth?: number; corner?: Corner };
  height?: number;
  wallColor?: string;
  floor?: 'oak' | 'concrete';
}

export interface ExhibitionInput {
  title?: string;
  room?: RoomInput;
  artworks: ArtworkInput[];
  /** Order of the guided walk as artwork ids. Defaults to the order of `artworks`. */
  tour?: string[];
}

/* ---------- normalized (all defaults applied) ---------- */

export interface Frame {
  preset: FramePresetId;
  profile: FrameProfileId;
  width: number;
  depth: number;
}

export interface Passepartout {
  width: { top: number; right: number; bottom: number; left: number };
  color: string;
  bevel: boolean;
}

export interface Artwork extends Omit<ArtworkInput, 'frame' | 'passepartout' | 'position' | 'height'> {
  position: number;
  height: number;
  frame: Frame | null;
  passepartout: Passepartout | null;
  links: LinkInput[];
  details: DetailInput[];
}

export interface Room {
  shape: RoomShapeId;
  /** Set for shape 'L', null otherwise. */
  notch: Notch | null;
  /** Outer radius for 'circle' and 'ring' (then width = depth = 2 × radius), null otherwise. */
  radius: number | null;
  /** Column radius for 'ring', null otherwise. */
  innerRadius: number | null;
  width: number;
  depth: number;
  height: number;
  wallColor: string;
  floor: 'oak' | 'concrete';
}

export interface Exhibition {
  title: string;
  room: Room;
  artworks: Artwork[];
  /** Artwork ids in guided-walk order. */
  tour: string[];
}

const SHAPES: RoomShapeId[] = ['rect', 'L', 'circle', 'ring'];
const CORNERS: Corner[] = ['ne', 'nw', 'se', 'sw'];
/** Narrowest an L's arm may be, so there is room to walk and step back. */
const MIN_ARM = 2;

/** Wall ids available in a room. */
export function roomWalls(room: Room): string[] {
  switch (room.shape) {
    case 'L':
      return lFloorPlan(room.width, room.depth, room.notch!).walls;
    case 'circle':
      return ['wall'];
    case 'ring':
      return ['outer', 'inner'];
    default:
      return ['north', 'south', 'east', 'west'];
  }
}

function normalizeNotch(input: RoomInput['notch'], width: number, depth: number): Notch {
  const n = input ?? {};
  const corner = n.corner ?? 'ne';
  if (!CORNERS.includes(corner)) throw new Error(`room.notch.corner must be one of ${CORNERS.join(', ')}`);
  const notch = {
    width: positive(n.width, width / 2, 'room.notch.width'),
    depth: positive(n.depth, depth / 2, 'room.notch.depth'),
    corner,
  };
  if (width - notch.width < MIN_ARM || depth - notch.depth < MIN_ARM) {
    throw new Error(`room.notch must leave arms at least ${MIN_ARM} m wide`);
  }
  return notch;
}
const PRESETS: FramePresetId[] = ['oak', 'walnut', 'black', 'gold', 'white', 'none'];
const PROFILES: FrameProfileId[] = ['flat', 'classic', 'box'];

const DEFAULT_PROFILE: Record<FramePresetId, FrameProfileId> = {
  oak: 'flat',
  walnut: 'classic',
  black: 'flat',
  gold: 'classic',
  white: 'box',
  none: 'flat',
};

function positive(value: unknown, fallback: number, field: string): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${field} must be a positive number`);
  }
  return value;
}

function normalizeFrame(input: FrameInput | undefined, id: string): Frame | null {
  if (!input) return null;
  const preset = input.preset ?? 'oak';
  if (!PRESETS.includes(preset)) throw new Error(`artwork "${id}": unknown frame preset "${preset}"`);
  if (preset === 'none') return null;
  const profile = input.profile ?? DEFAULT_PROFILE[preset];
  if (!PROFILES.includes(profile)) throw new Error(`artwork "${id}": unknown frame profile "${profile}"`);
  return {
    preset,
    profile,
    width: positive(input.width, 0.045, `artwork "${id}" frame.width`),
    depth: positive(input.depth, profile === 'box' ? 0.05 : 0.03, `artwork "${id}" frame.depth`),
  };
}

function normalizePassepartout(input: PassepartoutInput | undefined, id: string): Passepartout | null {
  if (!input) return null;
  const w = input.width ?? 0.08;
  const width =
    typeof w === 'number'
      ? { top: w, right: w, bottom: w, left: w }
      : {
          top: positive(w.top, 0.08, `artwork "${id}" passepartout.width.top`),
          right: positive(w.right, 0.08, `artwork "${id}" passepartout.width.right`),
          bottom: positive(w.bottom, 0.08, `artwork "${id}" passepartout.width.bottom`),
          left: positive(w.left, 0.08, `artwork "${id}" passepartout.width.left`),
        };
  if (typeof w === 'number') positive(w, 0.08, `artwork "${id}" passepartout.width`);
  return { width, color: input.color ?? '#f7f4ec', bevel: input.bevel ?? true };
}

/** Allows http(s), mailto, tel and relative URLs; rejects javascript:, data: etc. */
export function isSafeHref(href: string): boolean {
  const scheme = /^\s*([a-z][a-z0-9+.-]*):/i.exec(href)?.[1]?.toLowerCase();
  return !scheme || ['http', 'https', 'mailto', 'tel'].includes(scheme);
}

export function normalizeExhibition(input: ExhibitionInput): Exhibition {
  if (!input || !Array.isArray(input.artworks)) throw new Error('exhibition.artworks must be an array');

  const r = input.room ?? {};
  const shape = r.shape ?? 'rect';
  if (!SHAPES.includes(shape)) throw new Error(`room.shape must be one of ${SHAPES.join(', ')}`);
  const round = shape === 'circle' || shape === 'ring';
  const radius = round ? positive(r.radius, shape === 'ring' ? 10 : 8, 'room.radius') : null;
  let innerRadius: number | null = null;
  if (shape === 'ring') {
    innerRadius = positive(r.innerRadius, Math.max(0.5, radius! - 4), 'room.innerRadius');
    if (radius! - innerRadius < MIN_ARM) throw new Error(`room: the ring corridor must be at least ${MIN_ARM} m wide`);
  } else if (shape === 'circle' && radius! < MIN_ARM) {
    throw new Error(`room.radius must be at least ${MIN_ARM} m`);
  }
  const width = round ? 2 * radius! : positive(r.width, 10, 'room.width');
  const depth = round ? 2 * radius! : positive(r.depth, 14, 'room.depth');
  const room: Room = {
    shape,
    notch: shape === 'L' ? normalizeNotch(r.notch, width, depth) : null,
    radius,
    innerRadius,
    width,
    depth,
    height: positive(r.height, 3.6, 'room.height'),
    wallColor: r.wallColor ?? '#f1eee8',
    floor: r.floor ?? 'oak',
  };
  const walls = roomWalls(room);

  const seen = new Set<string>();
  const artworks = input.artworks.map((a, i): Artwork => {
    if (!a.id) throw new Error(`artworks[${i}] is missing an id`);
    if (seen.has(a.id)) throw new Error(`duplicate artwork id "${a.id}"`);
    seen.add(a.id);
    if (!a.src) throw new Error(`artwork "${a.id}" is missing src`);
    if (!walls.includes(a.wall)) throw new Error(`artwork "${a.id}": wall must be one of ${walls.join(', ')}`);
    positive(a.size?.w, NaN, `artwork "${a.id}" size.w`);
    if (a.size.h !== undefined) positive(a.size.h, NaN, `artwork "${a.id}" size.h`);

    return {
      ...a,
      position: a.position ?? 0,
      height: positive(a.height, 1.55, `artwork "${a.id}" height`),
      frame: normalizeFrame(a.frame, a.id),
      passepartout: normalizePassepartout(a.passepartout, a.id),
      links: (a.links ?? []).map((l, j) => {
        if (!l?.label || !l?.href) throw new Error(`artwork "${a.id}" links[${j}] needs label and href`);
        if (!isSafeHref(l.href)) throw new Error(`artwork "${a.id}" links[${j}]: unsupported URL "${l.href}"`);
        return l;
      }),
      details: a.details ?? [],
    };
  });

  const tour = input.tour ?? artworks.map((a) => a.id);
  for (const id of tour) {
    if (!seen.has(id)) throw new Error(`tour references unknown artwork id "${id}"`);
  }
  if (new Set(tour).size !== tour.length) throw new Error('tour contains duplicate artwork ids');

  return { title: input.title ?? '', room, artworks, tour };
}
