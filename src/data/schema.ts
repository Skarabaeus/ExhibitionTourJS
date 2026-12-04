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

export type WallLabelSide = 'right' | 'left' | 'below';

/** A printed card on the wall beside the artwork: title, artist, year and an optional text. */
export interface WallLabelInput {
  /** Where the card hangs, seen facing the wall. Default 'right'. */
  side?: WallLabelSide;
  /** Short plain text under title and artist. Blank lines start new paragraphs. */
  text?: string;
  /** Card width in meters. Default 0.4. */
  width?: number;
  /**
   * Height of the card's center above the floor in meters. Default: beside the
   * frame aligned with its bottom edge (at least 1.1 m), or just under it for 'below'.
   */
  height?: number;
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
  /** Id of the level (floor) the artwork hangs on. Required when there is more than one level. */
  level?: string;
  /** Horizontal offset from the wall's center in meters; positive = right when facing the wall. */
  position?: number;
  /** Height of the artwork's center above the floor in meters. */
  height?: number;
  frame?: FrameInput;
  passepartout?: PassepartoutInput;
  /** Wall label; true uses the exhibition's `labels` settings, false turns it off for this work. */
  label?: boolean | WallLabelInput;
  /** Ceiling spotlight aimed at the work. Default true; false leaves it in the room's ambient light. */
  spotlight?: boolean;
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

/**
 * A floor of the building. Every level has the room's shape and size; it may
 * change the look (e.g. to match a theme) and has its own guided walk.
 */
export interface LevelInput {
  id: string;
  /** E.g. "Ground floor — Landscapes". */
  title?: string;
  /** Short name for the level button on the map, e.g. "0", "1", "EG". Default: 1, 2, 3… */
  label?: string;
  /** Overrides room.wallColor on this level. */
  wallColor?: string;
  /** Overrides room.floor on this level. */
  floor?: 'oak' | 'concrete';
  /** Guided-walk order on this level. Default: the level's works in `tour` (or `artworks`) order. */
  tour?: string[];
}

export interface ExhibitionInput {
  title?: string;
  room?: RoomInput;
  /** Floors, bottom first. Omit for a single-room exhibition. */
  levels?: LevelInput[];
  artworks: ArtworkInput[];
  /** Order of the guided walk as artwork ids. Defaults to the order of `artworks`. */
  tour?: string[];
  /** Wall labels for every artwork (true, or default settings); an artwork's `label` overrides it. Default: none. */
  labels?: boolean | WallLabelInput;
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

export interface WallLabel {
  side: WallLabelSide;
  text: string;
  width: number;
  /** null = automatic. */
  height: number | null;
}

export interface Artwork extends Omit<ArtworkInput, 'frame' | 'passepartout' | 'position' | 'height' | 'level' | 'label' | 'spotlight'> {
  level: string;
  spotlight: boolean;
  label: WallLabel | null;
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

export interface Level {
  id: string;
  title: string;
  label: string;
  /** The exhibition's room with this level's look applied. */
  room: Room;
  /** Artwork ids in guided-walk order on this level. */
  tour: string[];
}

export interface Exhibition {
  title: string;
  /** The shared floor plan (the first level's look). */
  room: Room;
  /** At least one; a single-room exhibition has one level with id "main". */
  levels: Level[];
  artworks: Artwork[];
  /** Artwork ids in guided-walk order, level by level. */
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

const LABEL_SIDES: WallLabelSide[] = ['right', 'left', 'below'];

function normalizeLabel(
  own: boolean | WallLabelInput | undefined,
  shared: boolean | WallLabelInput | undefined,
  id: string,
): WallLabel | null {
  if (own === false || (own === undefined && !shared)) return null;
  const input = { ...(typeof shared === 'object' ? shared : {}), ...(typeof own === 'object' ? own : {}) };
  const side = input.side ?? 'right';
  if (!LABEL_SIDES.includes(side)) throw new Error(`artwork "${id}" label.side must be one of ${LABEL_SIDES.join(', ')}`);
  return {
    side,
    text: input.text ?? '',
    width: positive(input.width, 0.4, `artwork "${id}" label.width`),
    height: input.height === undefined ? null : positive(input.height, NaN, `artwork "${id}" label.height`),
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

  const levelInputs: LevelInput[] = input.levels?.length ? input.levels : [{ id: 'main' }];
  const levelIds = new Set<string>();
  for (const [i, l] of levelInputs.entries()) {
    if (!l?.id) throw new Error(`levels[${i}] is missing an id`);
    if (levelIds.has(l.id)) throw new Error(`duplicate level id "${l.id}"`);
    levelIds.add(l.id);
  }
  const multiLevel = levelInputs.length > 1;

  const seen = new Set<string>();
  const artworks = input.artworks.map((a, i): Artwork => {
    if (!a.id) throw new Error(`artworks[${i}] is missing an id`);
    if (seen.has(a.id)) throw new Error(`duplicate artwork id "${a.id}"`);
    seen.add(a.id);
    if (!a.src) throw new Error(`artwork "${a.id}" is missing src`);
    const level = a.level ?? (multiLevel ? undefined : levelInputs[0].id);
    if (level === undefined) throw new Error(`artwork "${a.id}" needs a level (one of ${[...levelIds].join(', ')})`);
    if (!levelIds.has(level)) throw new Error(`artwork "${a.id}": level must be one of ${[...levelIds].join(', ')}`);
    if (!walls.includes(a.wall)) throw new Error(`artwork "${a.id}": wall must be one of ${walls.join(', ')}`);
    positive(a.size?.w, NaN, `artwork "${a.id}" size.w`);
    if (a.size.h !== undefined) positive(a.size.h, NaN, `artwork "${a.id}" size.h`);

    return {
      ...a,
      level,
      position: a.position ?? 0,
      height: positive(a.height, 1.55, `artwork "${a.id}" height`),
      frame: normalizeFrame(a.frame, a.id),
      label: normalizeLabel(a.label, input.labels, a.id),
      spotlight: a.spotlight ?? true,
      passepartout: normalizePassepartout(a.passepartout, a.id),
      links: (a.links ?? []).map((l, j) => {
        if (!l?.label || !l?.href) throw new Error(`artwork "${a.id}" links[${j}] needs label and href`);
        if (!isSafeHref(l.href)) throw new Error(`artwork "${a.id}" links[${j}]: unsupported URL "${l.href}"`);
        return l;
      }),
      details: a.details ?? [],
    };
  });

  const fullTour = input.tour ?? artworks.map((a) => a.id);
  checkTour(fullTour, seen, 'tour');
  const levelOf = new Map(artworks.map((a) => [a.id, a.level]));

  const levels = levelInputs.map((l, i): Level => {
    const tour = l.tour ?? fullTour.filter((id) => levelOf.get(id) === l.id);
    checkTour(tour, seen, `level "${l.id}" tour`);
    const stray = tour.find((id) => levelOf.get(id) !== l.id);
    if (stray) throw new Error(`level "${l.id}" tour: artwork "${stray}" hangs on level "${levelOf.get(stray)}"`);
    return {
      id: l.id,
      title: l.title ?? '',
      label: l.label ?? String(i + 1),
      room: { ...room, wallColor: l.wallColor ?? room.wallColor, floor: l.floor ?? room.floor },
      tour,
    };
  });

  return { title: input.title ?? '', room, levels, artworks, tour: levels.flatMap((l) => l.tour) };
}

function checkTour(tour: string[], ids: Set<string>, field: string) {
  for (const id of tour) {
    if (!ids.has(id)) throw new Error(`${field} references unknown artwork id "${id}"`);
  }
  if (new Set(tour).size !== tour.length) throw new Error(`${field} contains duplicate artwork ids`);
}
