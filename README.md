# exhibition-tour

A 3D gallery room built with Three.js: pictures hang on the walls in real frames and passepartouts, visitors walk from work to work, and a click opens a fullscreen detail view with text and links.

![Demo room](demoroom.png)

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
| `joystick` | thumbstick (bottom left) for walking in free mode: `true` · `false` | on touch screens |
| `loading`  | `lazy` (starts when scrolled near) · `eager`    | `lazy`   |

Methods: `next()`, `prev()`, `goToArtwork(id)`, `goToLevel(indexOrId)`, `openArtwork(id)`, `setMode(mode)`, and `.tour` for the full API.

Events (bubbling): `ready`, `stop-change`, `stop-arrive`, `artwork-click`, `mode-change`, `level-change`, `lightbox-open`, `lightbox-close`.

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
    "label": { "text": "Painted on site over three mornings." },  // optional wall label, see below
    "spotlight": false,                        // optional, default true: no ceiling spotlight on this work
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

The demo shows each shape, hung over two levels: `/?room=l`, `/?room=circle`, `/?room=ring`.

### Wall labels

A printed card on the wall beside the work, like in a museum: title, then artist and year, then an optional short `text`. Clicking it counts as clicking the artwork, and a guided stop frames the work and its label together. The map shows labels as faint lines next to the works.

```jsonc
"labels": true,                                  // every work gets one (or default settings: { "side": "left" })
"artworks": [
  { "id": "harbor", "label": { "text": "Painted on site over three mornings." }, … },
  { "id": "dunes", "label": { "side": "below", "width": 0.3 }, … },
  { "id": "grid", "label": false, … }            // none for this one
]
```

| Field | Meaning | Default |
| --- | --- | --- |
| `side` | `right` · `left` · `below`, seen facing the wall | `right` |
| `text` | plain text; blank lines start paragraphs; cut off with … past 60 cm | – |
| `width` | card width in meters | `0.4` |
| `height` | center height in meters | beside: aligned with the frame's bottom edge (≥ 1.1 m); below: just under the frame |

The card is 10 cm from the frame. Leave room on the wall for it: the tour doesn't check whether it runs into another work or off the wall. Labels are larger than real ones so they're readable from the stop. They use the tour container's font, so a web font works once it's loaded. The full `description` stays in the lightbox. In the Astro example a work's `labelText` frontmatter fills the text.

### Levels

A building with several floors: list them in `levels` (bottom first) and give every artwork a `level`. All levels share the room's shape and size; each can change the look to suit its theme and has its own guided walk.

```jsonc
"levels": [
  { "id": "landscapes", "title": "Landscapes" },
  { "id": "abstraction", "title": "Abstraction", "label": "2", "wallColor": "#e6e8ea", "floor": "concrete", "tour": ["grid", "ochre"] }
],
"artworks": [{ "id": "grid", "level": "abstraction", "wall": "west", … }]
```

- `title`: shown on the map; `label`: the map's level button (default 1, 2, 3…).
- `wallColor`, `floor`: override the room's look on that level.
- `tour`: the walk on that level; defaults to the level's works in the top-level `tour` (or `artworks`) order.

One level is shown at a time. Visitors change level with the buttons on the map, by walking on past the last stop (or back before the first), or by clicking a work on another level. Pictures load per level, the neighbouring levels in the background. Without `levels` the exhibition is one room, as before.

### Materials

Surfaces come from a fixed set of presets: Three.js [`MeshStandardMaterial`](https://threejs.org/docs/#api/en/materials/MeshStandardMaterial)s with textures generated in code, so no image files are needed. They can't be swapped for custom Three.js materials through the JSON.

| Where | Setting | Options |
| --- | --- | --- |
| Walls | `room.wallColor` / `levels[].wallColor` | any CSS color, matte finish (default `#f1eee8`) |
| Floor | `room.floor` / `levels[].floor` | `oak` (planks, default) · `concrete` |
| Ceiling, skirting | – | off-white, fixed |
| Frame | `frame.preset` | see below |
| Passepartout | `passepartout.color` | any CSS color (default `#f7f4ec`), optional bevelled core (`bevel`) |

| Frame preset | Look | Default profile |
| --- | --- | --- |
| `oak` | light oak, visible grain | `flat` |
| `walnut` | dark walnut, satin | `classic` |
| `black` | black satin lacquer | `flat` |
| `white` | white lacquer | `box` |
| `gold` | polished gilt metal | `classic` |
| `none` | no frame (the picture hangs bare, or on its passepartout) | – |

Profiles (`frame.profile`): `flat` (modern strip, chamfered sight edge), `classic` (traditional moulding with bead and cove), `box` (deep shadow-gap frame). `frame.width` is the face width and `frame.depth` the distance from the wall, in meters. A passepartout `width` can be one number or `{ top, right, bottom, left }`.

## Development

```sh
npm run dev         # demo at http://localhost:5173 (demo/)
npm run build       # typecheck + dist/ (lib, standalone, types)
```
