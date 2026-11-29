/**
 * Minimap styles. Theme with CSS custom properties on any ancestor, e.g.
 *   exhibition-tour { --et-map-bg: #fff; --et-map-accent: #c60; }
 */
export const MINIMAP_CSS = /* css */ `
.et-map {
  --_bg: var(--et-map-bg, var(--et-ui-bg, rgb(0 0 0 / 0.55)));
  --_fg: var(--et-map-fg, var(--et-ui-fg, #eee));
  --_floor: var(--et-map-floor, color-mix(in srgb, var(--_fg) 14%, transparent));
  --_wall: var(--et-map-wall, color-mix(in srgb, var(--_fg) 70%, transparent));
  --_art: var(--et-map-art, color-mix(in srgb, var(--_fg) 55%, transparent));
  --_accent: var(--et-map-accent, #e8d3a6);
  --_you: var(--et-map-you, #6cf);

  position: absolute; top: 12px; right: 12px; z-index: 1;
  padding: 8px; border-radius: 10px; background: var(--_bg); color: var(--_fg);
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  font: 12px/1.2 var(--et-font, system-ui, sans-serif);
  user-select: none; -webkit-user-select: none;
}
.et-map[hidden] { display: none; }
.et-map-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.et-map-title { opacity: 0.75; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.et-map-toggle {
  all: unset; cursor: pointer; width: 20px; height: 20px; border-radius: 5px;
  display: grid; place-items: center; color: inherit; flex: none;
}
.et-map-toggle:hover { background: rgb(255 255 255 / 0.12); }
.et-map-toggle:focus-visible { outline: 2px solid var(--et-focus, #9cf); }
.et-map-toggle svg { width: 14px; height: 14px; stroke: currentColor; fill: none; stroke-width: 2; }
.et-map.et-collapsed .et-map-body { display: none; }
.et-map.et-collapsed .et-map-toggle svg { transform: rotate(180deg); }
.et-map-body { display: flex; gap: 6px; align-items: flex-start; margin-top: 6px; }
.et-map-plan { display: block; flex: none; overflow: visible; }
.et-map-levels { display: flex; flex-direction: column; gap: 3px; flex: none; }
.et-map-levels[hidden] { display: none; }
.et-map-level {
  all: unset; box-sizing: border-box; cursor: pointer; width: 26px; height: 26px; border-radius: 6px;
  display: grid; place-items: center; color: inherit; font: 600 12px/1 var(--et-font, system-ui, sans-serif);
  font-variant-numeric: tabular-nums; background: rgb(255 255 255 / 0.06);
}
.et-map-level:hover { background: rgb(255 255 255 / 0.14); }
.et-map-level:focus-visible { outline: 2px solid var(--et-focus, #9cf); }
.et-map-level[aria-pressed='true'] { background: var(--_accent); color: #1a1a1a; cursor: default; }

.et-map-floor { fill: var(--_floor); fill-rule: evenodd; stroke: var(--_wall); stroke-width: 1.5px; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.et-map-art { cursor: pointer; }
.et-map-art line { stroke-linecap: round; vector-effect: non-scaling-stroke; }
.et-map-art .et-hit { stroke: transparent; stroke-width: 14px; }
.et-map-art .et-mark { stroke: var(--_art); stroke-width: 4px; }
.et-map-art:hover .et-mark, .et-map-art:focus-visible .et-mark { stroke: var(--_fg); }
.et-map-art .et-label { stroke: var(--_art); stroke-width: 2px; opacity: 0.6; }
.et-map-art.et-current .et-mark { stroke: var(--_accent); stroke-width: 5px; }
.et-map-art:focus { outline: none; }
.et-map-you .et-cone { fill: var(--_you); opacity: 0.28; }
.et-map-you .et-dot { fill: var(--_you); stroke: var(--_bg); stroke-width: 1.5px; vector-effect: non-scaling-stroke; }
`;
