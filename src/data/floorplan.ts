/**
 * Floor-plan outlines as plain data (no Three.js), shared by validation and
 * the scene. Coordinates are [x, z] in meters; north = -z, east = +x.
 */

export type Corner = 'ne' | 'nw' | 'se' | 'sw';

export interface Notch {
  /** Size of the cut-out along x (east-west). */
  width: number;
  /** Size of the cut-out along z (north-south). */
  depth: number;
  corner: Corner;
}

export interface FloorPlan {
  outline: [number, number][];
  /** walls[i] is the edge from outline[i] to outline[i + 1] (wrapping). */
  walls: string[];
}

const FLIP_X: Record<string, string> = { east: 'west', west: 'east', 'inner-east': 'inner-west', 'inner-west': 'inner-east' };
const FLIP_Z: Record<string, string> = { north: 'south', south: 'north', 'inner-north': 'inner-south', 'inner-south': 'inner-north' };

/**
 * An L: a w × d box with a notch.width × notch.depth rectangle cut out of one corner.
 * Outer walls keep their compass names (the two next to the notch are shorter);
 * the two walls around the notch are `inner-<ns>` and `inner-<ew>` after the notch corner,
 * e.g. a north-east notch gives `inner-north` and `inner-east`.
 */
export function lFloorPlan(w: number, d: number, notch: Notch): FloorPlan {
  const hw = w / 2;
  const hd = d / 2;
  const { width: nw, depth: nd } = notch;
  // Built for a north-east notch, then mirrored.
  const outline: [number, number][] = [
    [-hw, -hd],
    [hw - nw, -hd],
    [hw - nw, -hd + nd],
    [hw, -hd + nd],
    [hw, hd],
    [-hw, hd],
  ];
  let walls = ['north', 'inner-east', 'inner-north', 'east', 'south', 'west'];
  const mx = notch.corner.includes('e') ? 1 : -1;
  const mz = notch.corner.includes('n') ? 1 : -1;
  if (mx < 0) walls = walls.map((n) => FLIP_X[n] ?? n);
  if (mz < 0) walls = walls.map((n) => FLIP_Z[n] ?? n);
  return { outline: outline.map(([x, z]) => [x * mx, z * mz]), walls };
}
