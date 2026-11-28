/**
 * Lightbox styles. Theme with CSS custom properties on any ancestor, e.g.
 *   exhibition-tour { --et-lightbox-bg: #fff; --et-lightbox-fg: #111; }
 */
export const LIGHTBOX_CSS = /* css */ `
.et-lightbox {
  --_bg: var(--et-lightbox-bg, #0f0f0f);
  --_fg: var(--et-lightbox-fg, #f1f0ec);
  --_muted: var(--et-lightbox-muted, color-mix(in srgb, var(--_fg) 62%, transparent));
  --_line: var(--et-lightbox-line, color-mix(in srgb, var(--_fg) 14%, transparent));
  --_accent: var(--et-lightbox-accent, #e8d3a6);
  --_font: var(--et-lightbox-font, inherit);
  --_panel-w: var(--et-lightbox-panel-width, 380px);

  position: fixed; inset: 0; width: 100vw; height: 100dvh; max-width: none; max-height: none;
  margin: 0; padding: 0; border: 0; overflow: hidden;
  background: var(--_bg); color: var(--_fg); font-family: var(--_font);
}
.et-lightbox[open] {
  display: grid; grid-template-columns: minmax(0, 1fr) var(--_panel-w);
  animation: et-fade-in 0.22s ease-out;
}
.et-lightbox::backdrop { background: rgb(0 0 0 / 0.6); }
@keyframes et-fade-in { from { opacity: 0; } to { opacity: 1; } }

.et-stage {
  position: relative; overflow: hidden; touch-action: none; cursor: zoom-in;
  user-select: none; -webkit-user-select: none;
}
.et-stage.et-zoomed { cursor: grab; }
.et-stage.et-zoomed:active { cursor: grabbing; }
.et-stage img {
  position: absolute; top: 50%; left: 50%;
  max-width: calc(100% - 96px); max-height: calc(100% - 96px);
  transform: translate(-50%, -50%); transform-origin: center;
  box-shadow: 0 10px 40px rgb(0 0 0 / 0.45);
  -webkit-user-drag: none; user-select: none; will-change: transform;
}
.et-stage img.et-animate { transition: transform 0.22s ease-out; }
.et-stage img.et-loading { filter: blur(0.5px); }

.et-btn {
  all: unset; box-sizing: border-box; display: inline-grid; place-items: center;
  min-width: 40px; height: 40px; padding: 0 10px; border-radius: 999px; cursor: pointer;
  color: var(--_fg); background: color-mix(in srgb, var(--_bg) 55%, transparent);
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  font: 500 15px/1 var(--_font); transition: background 0.15s;
}
.et-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--_fg) 16%, transparent); }
.et-btn:focus-visible { outline: 2px solid var(--_accent); outline-offset: 2px; }
.et-btn:disabled { opacity: 0.3; cursor: default; }
.et-btn svg { width: 18px; height: 18px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }

.et-nav { position: absolute; top: 50%; translate: 0 -50%; z-index: 1; }
.et-nav.et-prev { left: 16px; }
.et-nav.et-next { right: 16px; }
.et-toolbar {
  position: absolute; left: 50%; bottom: 16px; translate: -50% 0; z-index: 1;
  display: flex; gap: 4px; align-items: center; padding: 4px; border-radius: 999px;
  background: color-mix(in srgb, var(--_bg) 55%, transparent);
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
}
.et-toolbar .et-btn { background: transparent; }
.et-zoom-level { min-width: 48px; text-align: center; font: 13px/1 var(--_font); font-variant-numeric: tabular-nums; color: var(--_muted); }
.et-close { position: absolute; top: 16px; right: 16px; z-index: 2; }

.et-info {
  overflow-y: auto; padding: 72px 32px 32px; border-left: 1px solid var(--_line);
  display: flex; flex-direction: column; gap: 20px;
}
.et-counter { font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--_muted); }
.et-info h2 { margin: 0; font-size: 26px; line-height: 1.2; font-weight: 600; text-wrap: balance; }
.et-meta { margin: 6px 0 0; color: var(--_muted); font-size: 15px; }
.et-details { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; font-size: 14px; }
.et-details dt { color: var(--_muted); }
.et-details dd { margin: 0; }
.et-desc { font-size: 15px; line-height: 1.6; }
.et-desc > :first-child { margin-top: 0; }
.et-desc > :last-child { margin-bottom: 0; }
.et-desc a { color: var(--_accent); }
.et-links { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.et-links a {
  display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; border-radius: 999px;
  border: 1px solid var(--_line); color: var(--_fg); text-decoration: none; font-size: 14px;
  transition: border-color 0.15s, background 0.15s;
}
.et-links a:hover { border-color: var(--_accent); background: color-mix(in srgb, var(--_accent) 10%, transparent); }
.et-links a:focus-visible { outline: 2px solid var(--_accent); outline-offset: 2px; }
.et-links svg { width: 14px; height: 14px; stroke: currentColor; fill: none; stroke-width: 2; }
.et-hidden { display: none !important; }

@media (max-width: 800px) {
  .et-lightbox[open] { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) auto; }
  .et-stage img { max-width: calc(100% - 24px); max-height: calc(100% - 72px); }
  .et-nav { display: none; }
  .et-info { max-height: 42dvh; padding: 20px; border-left: 0; border-top: 1px solid var(--_line); gap: 14px; }
  .et-info h2 { font-size: 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .et-lightbox[open] { animation: none; }
  .et-stage img.et-animate { transition: none; }
}
`;
