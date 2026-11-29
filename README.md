# exhibition-tour

A 3D gallery room built with Three.js: pictures hang on the walls in real frames and passepartouts, visitors walk from work to work, and a click opens a fullscreen detail view with text and links.

## Usage

### Web component (any site)

```html
<exhibition-tour src="/exhibition.json" style="--et-height: 80vh"></exhibition-tour>
<script type="module">import 'exhibition-tour/element';</script>
```

No bundler? Use `dist/exhibition-tour.standalone.js` (Three.js included) in a `<script type="module" src="…">`.

**Data:** the `data` property, a child `<script type="application/json">`, or the `src` attribute (first match wins).

| Attribute  | Values                                          | Default  |
|------------|-------------------------------------------------|----------|
| `src`      | URL of the exhibition JSON                      | –        |
| `mode`     | `guided` · `free`                               | `guided` |
| `controls` | `full` · `minimal` (no mode button) · `none`    | `full`   |
| `lightbox` | `false` disables the built-in detail view       | on       |
| `wheel`    | `focus` (only after clicking in) · `always` · `never` | `focus` |
| `map`      | floor plan with your position: `true` · `collapsed` · `false` | `true` (collapsed on narrow screens) |
| `loading`  | `lazy` (starts when scrolled near) · `eager`    | `lazy`   |

Methods: `next()`, `prev()`, `goToArtwork(id)`, `openArtwork(id)`, `setMode(mode)`, and `.tour` for the full API.

Events (bubbling): `ready`, `stop-change`, `stop-arrive`, `artwork-click`, `mode-change`, `lightbox-open`, `lightbox-close`.

Styling: `--et-height`, `--et-background`, `--et-ui-bg`, `--et-ui-fg`, `--et-font`, `--et-focus`, `--et-lightbox-bg|fg|muted|line|accent|font|panel-width`, `--et-map-bg|fg|floor|wall|art|accent|you`, plus `::part(label)`, `::part(controls)` and `::part(map)`.

Any other light-DOM content (e.g. a server-rendered list of the works) stays hidden while the 3D room runs and is shown when WebGL isn't available. Without such content a thumbnail grid with the lightbox is generated.

### JavaScript API (no custom element)

```ts
import { ExhibitionTour } from 'exhibition-tour';
const tour = new ExhibitionTour(container, { mode: 'guided', wheel: 'always' });
await tour.load(data);
```

### Astro

See [`examples/astro`](examples/astro): artworks are Markdown files in a content collection (the body becomes the description), exhibitions are JSON files that reference them and say how each one hangs. `src/components/ExhibitionTour.astro` is a drop-in wrapper.

```sh
npm install && npm run build      # in this folder first: builds dist/
cd examples/astro && npm install && npm run dev
```

## Exhibition JSON

```jsonc
{
  "title": "Spring Exhibition",
  "room": { "width": 10, "depth": 14, "height": 3.6, "wallColor": "#f1eee8", "floor": "oak" },
  "tour": ["harbor", "ochre"],                 // optional; defaults to the artworks order
  "artworks": [{
    "id": "harbor",
    "src": "/art/harbor.jpg",                  // wall texture (≤ 2048 px recommended)
    "fullSrc": "/art/harbor@4k.jpg",           // optional, for the lightbox
    "size": { "w": 1.0 },                      // meters; h follows the aspect ratio
    "wall": "north",                           // depends on room.shape, see Room shapes
    "position": -2.2,                          // meters from the wall center, + = right when facing it
    "height": 1.55,                            // center height in meters
    "frame": { "preset": "oak", "profile": "flat", "width": 0.04, "depth": 0.03 },
    "passepartout": { "width": 0.1, "color": "#f8f6f0", "bevel": true },
    "title": "Harbor at Dawn", "artist": "A. Example", "year": "2024",
    "description": "Plain text. Blank line = new paragraph.",
    "descriptionHtml": "<p>Trusted HTML instead of description</p>",
    "details": [{ "label": "Medium", "value": "Oil on linen" }],
    "links": [{ "label": "Buy print", "href": "https://…" }]
  }]
}
```

### Room shapes

`room.shape` is `"rect"` (default), `"L"`, `"circle"` or `"ring"`.

| Shape | Size | Walls |
| --- | --- | --- |
| `rect` | `width`, `depth` | `north`, `south`, `east`, `west` |
| `L` | `width`, `depth`, `notch` | as `rect`, plus `inner-…` (see below) |
| `circle` | `radius` (default 8) | `wall` |
| `ring` | `radius` (default 10), `innerRadius` (default `radius` − 4) | `outer`, `inner` (the central column) |

An L is the `width` × `depth` box with a `notch` cut out of one corner (defaults: half the width and depth, `"ne"`):

```jsonc
"room": { "shape": "L", "width": 12, "depth": 12, "notch": { "width": 5, "depth": 6, "corner": "ne" } }
```

Its walls are `north`, `south`, `east`, `west` (the two beside the notch are shorter, `position` is still measured from their own center) plus the two walls around the notch, named after its corner: a `"ne"` notch gives `inner-north` and `inner-east`, a `"sw"` notch `inner-south` and `inner-west`. Each arm must be at least 2 m wide.

On the curved walls of `circle` and `ring`, `position` is meters along the wall from its north point, positive to the right when facing the wall (clockwise seen from above on the outer wall, counter-clockwise on the column). Flat frames sit with their edges touching a concave wall; on the convex column their edges stand off, and a console warning appears once that gap passes 4 cm (on a 6 m column that's a frame about 1.4 m wide). A ring corridor must be at least 2 m wide; guided walks follow its curve.

The demo shows each shape: `/?room=l`, `/?room=circle`, `/?room=ring`.

Frame presets: `oak`, `walnut`, `black`, `white`, `gold`, `none`. Profiles: `flat`, `classic`, `box`. A passepartout `width` can be one number or `{ top, right, bottom, left }`.

## Development

```sh
npm run dev         # demo at http://localhost:5173 (demo/)
npm run build       # typecheck + dist/ (lib, standalone, types)
```
