import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { normalizeExhibition, type Artwork, type Exhibition, type ExhibitionInput } from './data/schema';
import { buildArtwork, type ArtworkObject } from './scene/Artwork';
import { buildAmbient, buildSpotlight, DEFAULT_LIGHTING, type LightingOptions } from './scene/Lighting';
import { buildRoom, type RoomObject } from './scene/Room';
import { FreeLook } from './navigation/FreeLook';
import { GuidedTour } from './navigation/GuidedTour';
import { computeStops, EYE_HEIGHT, yawPitchFromCamera, type Stop } from './navigation/pose';
import { Lightbox } from './ui/Lightbox';
import { Minimap, type MinimapArtwork } from './ui/Minimap';

export type NavigationMode = 'guided' | 'free';

export interface ExhibitionTourOptions {
  lighting?: Partial<LightingOptions>;
  /** Cap on device pixel ratio for performance. */
  maxPixelRatio?: number;
  /** Starting navigation mode. Default: 'guided'. */
  mode?: NavigationMode;
  /** Skip walking animations. Default: follows `prefers-reduced-motion`. */
  reducedMotion?: boolean;
  /**
   * Built-in fullscreen detail view, opened by clicking the artwork you're
   * standing at or pressing Enter. Set false to handle `artwork-click` yourself.
   * Default: true.
   */
  lightbox?: boolean;
  /**
   * Mouse-wheel navigation. 'always' suits full-page tours; 'focus' (only after
   * the visitor clicked into the tour) lets the page scroll past an embedded
   * tour; 'never' disables it. Default: 'always'.
   */
  wheel?: 'always' | 'focus' | 'never';
  /**
   * Floor-plan overlay (top right) showing where the visitor is; click an
   * artwork on it to walk there. Default: true.
   */
  map?: boolean | MapOptions;
}

export interface MapOptions {
  /** Pixel size of the plan's longer side. Default 160. */
  size?: number;
  /** Start collapsed to just the header. Default false. */
  collapsed?: boolean;
}

export interface LightboxDetail {
  artwork: Artwork;
}

export interface ArtworkClickDetail {
  artwork: Artwork;
  /** True when the visitor was already standing at this artwork (e.g. open a detail view). */
  atArtwork: boolean;
}

export interface StopChangeDetail {
  index: number;
  total: number;
  /** null for the entrance overview. */
  artwork: Artwork | null;
}

export interface ModeChangeDetail {
  mode: NavigationMode;
}

const WALL_GAP = 0.002; // keep frame backs off the wall surface
/** Gap (m) between a flat frame and a curved wall above which we warn. */
const MAX_STANDOFF = 0.04;

/**
 * Framework-agnostic core. Mount it into any element:
 *   const tour = new ExhibitionTour(el); await tour.load(data);
 *
 * Events dispatched on the container (bubbling, composed):
 *   `artwork-click` CustomEvent<ArtworkClickDetail>
 *   `stop-change`   CustomEvent<StopChangeDetail>   (walk to a new stop begins)
 *   `stop-arrive`   CustomEvent<StopChangeDetail>   (camera reached the stop)
 *   `mode-change`   CustomEvent<ModeChangeDetail>
 *   `lightbox-open` / `lightbox-close`  CustomEvent<LightboxDetail>
 */
export class ExhibitionTour {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 0.05, 100);

  private exhibition: Exhibition | null = null;
  private room: RoomObject | null = null;
  private artworks: ArtworkObject[] = [];
  private content = new THREE.Group();
  private guided: GuidedTour | null = null;
  private free: FreeLook | null = null;
  private _mode: NavigationMode;
  private resizeObserver: ResizeObserver;
  private clock = new THREE.Clock();
  private dirty = true;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private downAt: { x: number; y: number } | null = null;
  private textureLoader = new THREE.TextureLoader();
  private readonly lighting: LightingOptions;
  private readonly reducedMotion: boolean;
  private readonly lightbox: Lightbox | null;
  private readonly map: Minimap | null;
  private readonly wheel: 'always' | 'focus' | 'never';
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    options: ExhibitionTourOptions = {},
  ) {
    this.lighting = { ...DEFAULT_LIGHTING, ...options.lighting };
    this._mode = options.mode ?? 'guided';
    this.wheel = options.wheel ?? 'always';
    this.reducedMotion = options.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, options.maxPixelRatio ?? 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%', touchAction: 'none', outline: 'none' });
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Exhibition room. Use arrow keys to walk from artwork to artwork.');
    container.appendChild(canvas);

    // Subtle environment reflections (needed for metallic frames like gold).
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.25;
    pmrem.dispose();

    this.scene.background = new THREE.Color('#1a1a1a');
    this.scene.add(this.content);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('keydown', this.onKeyDown);

    this.lightbox =
      options.lightbox === false
        ? null
        : new Lightbox(container, {
            // Browsing inside the lightbox moves the visitor along, so closing
            // it leaves them standing in front of the artwork they last viewed.
            onNavigate: (art) => {
              const i = this.guided?.getStops().findIndex((s) => s.artwork?.id === art.id) ?? -1;
              if (i >= 0) this.guided!.goTo(i, { instant: true });
            },
            onOpen: (artwork) => this.emit<LightboxDetail>('lightbox-open', { artwork }),
            onClose: (artwork) => {
              this.dirty = true;
              this.emit<LightboxDetail>('lightbox-close', { artwork });
            },
          });

    const map = options.map ?? true;
    this.map = map
      ? new Minimap(container, { ...(map === true ? {} : map), onSelect: (id) => this.goToArtwork(id) })
      : null;

    this.renderer.setAnimationLoop(this.tick);
  }

  async load(input: ExhibitionInput): Promise<void> {
    const exhibition = normalizeExhibition(input);
    const textures = await Promise.all(exhibition.artworks.map((a) => this.loadTexture(a.src)));
    if (this.disposed) {
      textures.forEach((t) => t.dispose());
      return;
    }
    this.clearContent();
    this.exhibition = exhibition;

    const room = buildRoom(exhibition.room);
    this.room = room;
    this.content.add(room.group);
    this.content.add(buildAmbient(exhibition.room, room.shape));

    const mapArtworks: MinimapArtwork[] = [];
    exhibition.artworks.forEach((data, i) => {
      const art = buildArtwork(data, textures[i]);
      const placement = room.shape.place(data.wall, data.position, data.height, art.outerW);
      if (placement.standoff > MAX_STANDOFF) {
        console.warn(
          `exhibition-tour: artwork "${data.id}" is too wide for its curved wall "${data.wall}"` +
            (Number.isFinite(placement.standoff) ? ` (stands ${Math.round(placement.standoff * 100)} cm off it)` : ''),
        );
      }
      art.group.position.copy(placement.position).addScaledVector(placement.normal, WALL_GAP);
      art.group.rotation.y = placement.rotationY;
      this.content.add(art.group);
      this.artworks.push(art);
      const right = { x: Math.cos(placement.rotationY), z: -Math.sin(placement.rotationY) };
      const half = art.outerW / 2;
      const { x, z } = placement.position;
      mapArtworks.push({
        id: data.id,
        label: [data.title ?? data.id, data.artist].filter(Boolean).join(', '),
        a: [x - right.x * half, z - right.z * half],
        b: [x + right.x * half, z + right.z * half],
      });

      const spot = buildSpotlight(art, placement, exhibition.room, i < this.lighting.maxShadowCasters, this.lighting.spotIntensity);
      this.content.add(spot, spot.target);
    });

    this.map?.setPlan({ room: exhibition.room, title: exhibition.title, artworks: mapArtworks });
    this.setupNavigation(exhibition);
    this.lightbox?.setItems(
      exhibition.tour.map((id) => exhibition.artworks.find((a) => a.id === id)!),
    );
    this.dirty = true;
  }

  /* ---------------- lightbox API ---------------- */

  /** Opens the fullscreen detail view (no-op when `lightbox: false`). */
  openArtwork(id: string) {
    this.lightbox?.open(id);
  }

  closeLightbox() {
    this.lightbox?.close();
  }

  /* ---------------- navigation API ---------------- */

  get mode(): NavigationMode {
    return this._mode;
  }

  setMode(mode: NavigationMode) {
    if (mode === this._mode) return;
    this._mode = mode;
    if (this.guided && this.free) {
      if (mode === 'free') {
        this.guided.enabled = false;
        this.free.enabled = true;
        if (!this.guided.animating) this.free.syncFromCamera();
        this.map?.setCurrent(null);
      } else {
        this.free.enabled = false;
        this.free.reset();
        this.guided.enabled = true;
        this.guided.goTo(this.guided.nearestStop());
      }
    }
    this.emit<ModeChangeDetail>('mode-change', { mode });
  }

  next() {
    this.ensureGuided();
    this.guided?.next();
  }

  prev() {
    this.ensureGuided();
    this.guided?.prev();
  }

  /** 0 = entrance, 1..n = artworks in tour order. */
  goToStop(index: number) {
    this.ensureGuided();
    this.guided?.goTo(index);
  }

  /** Walks to an artwork. Works in both modes; free mode stays free afterwards. */
  goToArtwork(id: string) {
    const i = this.guided?.getStops().findIndex((s) => s.artwork?.id === id) ?? -1;
    if (i >= 0) this.guided!.goTo(i);
  }

  get stopIndex() {
    return this.guided?.index ?? 0;
  }

  get stops(): StopChangeDetail[] {
    const stops = this.guided?.getStops() ?? [];
    return stops.map((s, index) => ({ index, total: stops.length, artwork: s.artwork }));
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('keydown', this.onKeyDown);
    this.lightbox?.dispose();
    this.map?.dispose();
    this.guided?.dispose();
    this.free?.dispose();
    this.clearContent();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    canvas.remove();
  }

  /* ---------------- internals ---------------- */

  private wheelAllowed = () => {
    if (this.wheel !== 'focus') return this.wheel === 'always';
    const canvas = this.renderer.domElement;
    return (canvas.getRootNode() as Document | ShadowRoot).activeElement === canvas;
  };

  private ensureGuided() {
    if (this._mode !== 'guided') this.setMode('guided');
  }

  private setupNavigation(exhibition: Exhibition) {
    const shape = this.room!.shape;
    this.guided?.dispose();
    this.free?.dispose();
    const canvas = this.renderer.domElement;

    const guided = new GuidedTour(this.camera, canvas, {
      space: shape,
      reducedMotion: this.reducedMotion,
      maxLookYaw: 1.1,
      maxLookPitch: 0.5,
      lookSensitivity: 0.003,
      wheelAllowed: this.wheelAllowed,
    });
    guided.setStops(this.buildStops(exhibition), false);
    guided.onStopChange = (index, stop) => {
      this.map?.setCurrent(stop.artwork?.id ?? null);
      this.emit<StopChangeDetail>('stop-change', this.stopDetail(index, stop));
    };
    guided.onArrive = (index, stop) => {
      if (this._mode === 'free') this.free?.syncFromCamera();
      this.emit<StopChangeDetail>('stop-arrive', this.stopDetail(index, stop));
      this.dirty = true;
    };

    const free = new FreeLook(this.camera, canvas, {
      eyeHeight: EYE_HEIGHT,
      speed: 1.8,
      lookSensitivity: 0.004,
      wheelAllowed: this.wheelAllowed,
      constrain: (p) => shape.constrain(p, 0.6),
    });
    free.onChange = () => (this.dirty = true);

    this.guided = guided;
    this.free = free;
    guided.enabled = this._mode === 'guided';
    free.enabled = this._mode === 'free';
    guided.goTo(0, { instant: true });
    if (this._mode === 'free') free.syncFromCamera();
  }

  private buildStops(exhibition: Exhibition): Stop[] {
    return this.room ? computeStops(this.room, this.artworks, exhibition.tour, this.camera) : [];
  }

  private stopDetail(index: number, stop: Stop): StopChangeDetail {
    return { index, total: this.guided?.count ?? 0, artwork: stop.artwork };
  }

  private emit<T>(type: string, detail: T) {
    this.container.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, composed: true }));
  }

  private loadTexture(src: string): Promise<THREE.Texture> {
    return new Promise((resolve) => {
      this.textureLoader.load(
        src,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
          resolve(tex);
        },
        undefined,
        () => {
          console.warn(`[exhibition-tour] failed to load ${src}`);
          const data = new Uint8Array([128, 128, 128, 255]);
          const tex = new THREE.DataTexture(data, 1, 1);
          tex.needsUpdate = true;
          resolve(tex);
        },
      );
    });
  }

  private clearContent() {
    this.content.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          // Picture textures are per-artwork; shared procedural textures are kept.
          if (o.name === 'picture') m.map?.dispose();
          m.dispose();
        }
      }
      if (o instanceof THREE.SpotLight) o.shadow.map?.dispose();
    });
    this.content.clear();
    this.artworks = [];
    this.room = null;
  }

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Viewing distances depend on the aspect ratio (portrait phones stand further back).
    if (this.exhibition && this.guided) this.guided.setStops(this.buildStops(this.exhibition), this._mode === 'guided');
    this.dirty = true;
  }

  private tick = () => {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (this.guided?.update(dt)) this.dirty = true;
    if (!this.guided?.animating && this.free?.update(dt)) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
    if (this.map) {
      const { x, z } = this.camera.position;
      this.map.setPose(x, z, yawPitchFromCamera(this.camera).yaw);
    }
    this.renderer.render(this.scene, this.camera);
  };

  private pick(e: PointerEvent): ArtworkObject | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.content.children, true);
    const id = hits[0]?.object.userData.artworkId as string | undefined;
    return id ? (this.artworks.find((a) => a.data.id === id) ?? null) : null;
  }

  private onPointerDown = (e: PointerEvent) => {
    this.downAt = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent) => {
    const start = this.downAt;
    this.downAt = null;
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return; // was a drag
    const art = this.pick(e);
    if (!art) return;
    const g = this.guided;
    const atArtwork = !!g && !g.animating && g.current?.artwork?.id === art.data.id && this.cameraNearStop();
    if (!atArtwork) this.goToArtwork(art.data.id);
    else this.lightbox?.open(art.data.id);
    this.emit<ArtworkClickDetail>('artwork-click', { artwork: art.data, atArtwork });
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.altKey || e.ctrlKey || e.metaKey) return;
    const art = this.guided?.current?.artwork;
    if (art && !this.guided!.animating && this.cameraNearStop()) {
      e.preventDefault();
      this.lightbox?.open(art.id);
    }
  };

  /** In free mode the visitor may have wandered off since arriving. */
  private cameraNearStop() {
    const stop = this.guided?.current;
    return !!stop && stop.pose.position.distanceTo(this.camera.position) < 0.3;
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.downAt) return;
    this.renderer.domElement.style.cursor = this.pick(e) ? 'pointer' : 'grab';
  };
}
