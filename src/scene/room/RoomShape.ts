import type * as THREE from 'three';

export interface WallPlacement {
  position: THREE.Vector3;
  rotationY: number;
  /** Unit normal pointing from the wall into the room. */
  normal: THREE.Vector3;
  /**
   * Visible gap between the side edges of a flat object of the requested width
   * and a convex wall (0 where it sits flush, Infinity if it can't fit at all).
   */
  standoff: number;
}

/** Starting point of the tour, on the floor plane (y is set by the caller). */
export interface EntrancePose {
  x: number;
  z: number;
  /** Yaw 0 = looking toward -Z. */
  yaw: number;
}

export interface RoomMaterials {
  floor: THREE.Material;
  ceiling: THREE.Material;
  wall: THREE.Material;
  skirting: THREE.Material;
  /** Meters per floor texture repeat. */
  floorTileSize: number;
  /** Floor texture, so a shape can set its repeat to match its own UVs. */
  floorMap: THREE.Texture;
}

/**
 * Floor plan of a room. Everything that depends on the room's outline goes
 * through this interface, so artworks, lights and navigation work for any shape.
 */
export interface RoomShape {
  /** Wall ids artworks can hang on. */
  readonly walls: readonly string[];
  /** Point the guided-tour flights bend toward (y is ignored). */
  readonly center: THREE.Vector3;
  wallLength(wall: string): number;
  /**
   * Placement on a wall: offset along the wall (right = positive when facing it), height above floor.
   * `width` lets a curved wall seat a flat object of that width without it cutting into the wall.
   */
  place(wall: string, offset: number, height: number, width?: number): WallPlacement;
  /** Moves `p` (in place, xz only) onto the walkable floor, at least `margin` from any wall. */
  constrain(p: THREE.Vector3, margin: number): THREE.Vector3;
  /** Whether `p` (xz) is on the floor and at least `margin` from every wall. */
  isClear(p: THREE.Vector3, margin: number): boolean;
  /**
   * Corners to pass on the way from `from` to `to` so the walk keeps `margin`
   * from the walls. Empty when the straight line is fine. Points are xz; y is 0.
   */
  route(from: THREE.Vector3, to: THREE.Vector3, margin: number): THREE.Vector3[];
  /** Distance from `from` along the horizontal direction `dir` to the nearest wall. */
  freeDistance(from: THREE.Vector3, dir: THREE.Vector3): number;
  entrance(): EntrancePose;
  /** Ceiling wash-light positions on the floor plane as [x, z]. */
  ambientLightPositions(): [number, number][];
  /** Floor, ceiling, walls and skirting. */
  buildGeometry(materials: RoomMaterials): THREE.Group;
}
