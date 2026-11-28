import * as THREE from 'three';

/* Small seeded value-noise so textures look the same on every load. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise2D(seed: number, size = 256) {
  const rand = mulberry32(seed);
  const grid = new Float32Array(size * size).map(() => rand());
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const at = (x: number, y: number) => grid[((y & (size - 1)) * size) + (x & (size - 1))];
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  return (x: number, y: number, octaves = 4) => {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += noise(x * freq, y * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r * 255, c.g * 255, c.b * 255];
}

function canvasTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface WoodTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * Long-grain wood: grain runs along the texture's U axis, so it follows the
 * length of each frame side.
 */
export function createWoodTextures(light: string, dark: string, seed = 1, width = 1024, height = 256): WoodTextures {
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  color.width = bump.width = width;
  color.height = bump.height = height;
  const cctx = color.getContext('2d')!;
  const bctx = bump.getContext('2d')!;
  const cimg = cctx.createImageData(width, height);
  const bimg = bctx.createImageData(width, height);

  const noise = makeNoise2D(seed);
  const [lr, lg, lb] = hexToRgb(light);
  const [dr, dg, db] = hexToRgb(dark);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Stretched noise: slow along x (grain direction), fast across y.
      const warp = noise(x / 180, y / 40, 3) * 6;
      const rings = Math.sin((y / height) * Math.PI * 26 + warp * 2.2);
      const fibre = noise(x / 6, y / 1.2, 2);
      let t = 0.5 + 0.35 * rings + 0.25 * (fibre - 0.5);
      // occasional darker figure
      t -= Math.max(0, noise(x / 90 + 50, y / 25, 2) - 0.62) * 1.2;
      t = Math.min(1, Math.max(0, t));
      const i = (y * width + x) * 4;
      cimg.data[i] = dr + (lr - dr) * t;
      cimg.data[i + 1] = dg + (lg - dg) * t;
      cimg.data[i + 2] = db + (lb - db) * t;
      cimg.data[i + 3] = 255;
      const h = 255 * (0.6 * t + 0.4 * fibre);
      bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = h;
      bimg.data[i + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  return { map: canvasTexture(color, true), bumpMap: canvasTexture(bump, false) };
}

/** Wide plank floor. One texture tile = `planks` planks across. */
export function createPlankFloorTexture(light = '#c9a77c', dark = '#9c7a52', planks = 6, size = 2048): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const noise = makeNoise2D(7);
  const rand = mulberry32(11);
  const [lr, lg, lb] = hexToRgb(light);
  const [dr, dg, db] = hexToRgb(dark);
  const plankW = size / planks;
  const plankShade = Array.from({ length: planks }, () => 0.85 + rand() * 0.3);
  const plankOffset = Array.from({ length: planks }, () => rand() * size);
  const plankJoint = Array.from({ length: planks }, () => rand() * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = Math.floor(x / plankW);
      const lx = x - p * plankW;
      const yy = (y + plankOffset[p]) % size;
      const warp = noise(lx / 30 + p * 13, yy / 200, 3) * 5;
      const rings = Math.sin((lx / plankW) * Math.PI * 9 + warp * 2);
      const fibre = noise(lx / 1.5 + p * 31, yy / 10, 2);
      let t = (0.55 + 0.25 * rings + 0.2 * (fibre - 0.5)) * plankShade[p];
      const seamX = lx < 2 || lx > plankW - 2;
      const seamY = Math.abs(y - plankJoint[p]) < 2;
      if (seamX || seamY) t *= 0.45;
      t = Math.min(1, Math.max(0, t));
      const i = (y * size + x) * 4;
      img.data[i] = dr + (lr - dr) * t;
      img.data[i + 1] = dg + (lg - dg) * t;
      img.data[i + 2] = db + (lb - db) * t;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(canvas, true);
}

export function createConcreteTexture(base = '#a7a39c', size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const noise = makeNoise2D(3);
  const [r, g, b] = hexToRgb(base);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = noise(x / 120, y / 120, 5) * 0.6 + noise(x / 4, y / 4, 2) * 0.4;
      const t = 0.85 + (n - 0.5) * 0.35;
      const i = (y * size + x) * 4;
      img.data[i] = r * t;
      img.data[i + 1] = g * t;
      img.data[i + 2] = b * t;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(canvas, true);
}
