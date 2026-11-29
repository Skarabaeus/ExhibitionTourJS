/** The same show hung in each room shape; `key` is the `?room=` value on the index page. */
export const ROOM_VARIANTS = [
  { key: 'rect', label: 'Rectangle', id: 'frame-study' },
  { key: 'l', label: 'L-shape', id: 'frame-study-l' },
  { key: 'circle', label: 'Round', id: 'frame-study-round' },
  { key: 'ring', label: 'Ring', id: 'frame-study-ring' },
] as const;

export type RoomVariant = (typeof ROOM_VARIANTS)[number];
