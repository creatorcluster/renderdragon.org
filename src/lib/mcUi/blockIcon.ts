import { getImage } from './assets';

export interface BlockFaceDef {
  tex: string;
  tint?: boolean;
}

export type BlockFaceName = 'up' | 'down' | 'north' | 'south' | 'east' | 'west';

export interface BlockModelDef {
  id: string;
  kind: string;
  faces: Record<BlockFaceName, BlockFaceDef>;
  overlay?: Partial<Record<BlockFaceName, BlockFaceDef>>;
}

export type BlockModelsMap = Record<string, BlockModelDef>;

export type BlockTextureGetter = (tex: string) => HTMLImageElement | null;

const GRASS_TINT: [number, number, number] = [0.474, 0.753, 0.353];
const LEAVES_TINT: [number, number, number] = [0.28, 0.71, 0.094];

export function tintForTexture(tex: string): [number, number, number] | null {
  if (tex === 'block/grass_block_top' || tex === 'block/grass_block_side_overlay') return GRASS_TINT;
  if (tex.endsWith('_leaves') || tex.endsWith('_leaves.png')) return LEAVES_TINT;
  return null;
}

/** Every logical block texture key a model needs (faces + overlays). */
export function blockModelTextures(model: BlockModelDef): string[] {
  const keys = new Set<string>();
  for (const face of Object.values(model.faces)) {
    if (face?.tex) keys.add(face.tex);
  }
  if (model.overlay) {
    for (const face of Object.values(model.overlay)) {
      if (face?.tex) keys.add(face.tex);
    }
  }
  return [...keys];
}

export function defaultBlockTextureGetter(tex: string): HTMLImageElement | null {
  return getImage(`/mc-ui/block-tex/${tex}.png`) ?? null;
}

/* ------------------------------------------------------------------ */
/* Isometric cube rasteriser                                           */
/* ------------------------------------------------------------------ */

const ICON_SIZE = 64;
const SS = 2; // 2x2 supersampling, matching the anti-aliasing of rendermite icons

interface Sample {
  r: number;
  g: number;
  b: number;
  a: number;
}

const pixelCache = new WeakMap<HTMLImageElement, ImageData | null>();

function getPixels(img: HTMLImageElement): ImageData | null {
  const cached = pixelCache.get(img);
  if (cached !== undefined) return cached;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      pixelCache.set(img, null);
      return null;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    pixelCache.set(img, data);
    return data;
  } catch {
    pixelCache.set(img, null);
    return null;
  }
}

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

function sampleTexture(
  img: HTMLImageElement | null | undefined,
  uu: number,
  vv: number,
  shade: number,
  tint: [number, number, number] | null,
): Sample {
  if (!img) return { r: 0, g: 0, b: 0, a: 0 };
  const data = getPixels(img);
  if (!data) return { r: 0, g: 0, b: 0, a: 0 };
  const frame = Math.min(data.width, data.height);
  const sx = Math.min(frame - 1, Math.floor(clamp01(uu) * frame));
  const sy = Math.min(frame - 1, Math.floor(clamp01(vv) * frame));
  const idx = (sy * data.width + sx) * 4;
  const a = data.data[idx + 3] / 255;
  if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  let r = (data.data[idx] / 255) * shade;
  let g = (data.data[idx + 1] / 255) * shade;
  let b = (data.data[idx + 2] / 255) * shade;
  if (tint) {
    r *= tint[0];
    g *= tint[1];
    b *= tint[2];
  }
  return { r, g, b, a };
}

function compositeOver(base: Sample, top: Sample): Sample {
  const outA = top.a + base.a * (1 - top.a);
  if (outA <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  const r = (top.r * top.a + base.r * base.a * (1 - top.a)) / outA;
  const g = (top.g * top.a + base.g * base.a * (1 - top.a)) / outA;
  const b = (top.b * top.a + base.b * base.a * (1 - top.a)) / outA;
  return { r, g, b, a: outA };
}

function sampleFace(
  model: BlockModelDef,
  faceName: BlockFaceName,
  uu: number,
  vv: number,
  shade: number,
  getTexture: BlockTextureGetter,
): Sample {
  const face = model.faces[faceName];
  if (!face) return { r: 0, g: 0, b: 0, a: 0 };
  const tint = face.tint ? tintForTexture(face.tex) : null;
  const base = sampleTexture(getTexture(face.tex), uu, vv, shade, tint);
  const overlay = model.overlay?.[faceName];
  if (!overlay) return base;
  const overlayTint = overlay.tint ? tintForTexture(overlay.tex) : null;
  const top = sampleTexture(getTexture(overlay.tex), uu, vv, shade, overlayTint);
  if (top.a <= 0) return base;
  return compositeOver(base, top);
}

interface FaceQuad {
  ox: number;
  oy: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  det: number;
  face: BlockFaceName;
  shade: number;
  flipU: boolean;
}

// Geometry validated against the rendermite 64x64 isometric block icons.
const TOP_ORIGIN = 32;
const TOP_EDGE = 29.5;
const TOP_HEIGHT = 14.5;
const SIDE_HEIGHT = 35.5;

const FACES: FaceQuad[] = [
  // Top (up): u flipped, full shade.
  {
    ox: TOP_ORIGIN,
    oy: -0.5,
    ax: TOP_EDGE,
    ay: TOP_HEIGHT,
    bx: -TOP_EDGE,
    by: TOP_HEIGHT,
    det: TOP_EDGE * TOP_HEIGHT - TOP_HEIGHT * -TOP_EDGE,
    face: 'up',
    shade: 1,
    flipU: true,
  },
  // Left visual face = east texture.
  {
    ox: 2.5,
    oy: 14,
    ax: TOP_EDGE,
    ay: TOP_HEIGHT,
    bx: 0,
    by: SIDE_HEIGHT,
    det: TOP_EDGE * SIDE_HEIGHT,
    face: 'east',
    shade: 0.65,
    flipU: false,
  },
  // Right visual face = north texture.
  {
    ox: TOP_ORIGIN,
    oy: 28.5,
    ax: TOP_EDGE,
    ay: -TOP_HEIGHT,
    bx: 0,
    by: SIDE_HEIGHT,
    det: TOP_EDGE * SIDE_HEIGHT,
    face: 'north',
    shade: 0.4,
    flipU: false,
  },
];

export function renderCubeIcon(
  model: BlockModelDef,
  getTexture: BlockTextureGetter = defaultBlockTextureGetter,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const out = ctx.createImageData(ICON_SIZE, ICON_SIZE);
  const outData = out.data;
  const samplesPerPixel = SS * SS;

  for (let py = 0; py < ICON_SIZE; py++) {
    for (let px = 0; px < ICON_SIZE; px++) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;

      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = px + (sx + 0.5) / SS;
          const y = py + (sy + 0.5) / SS;

          let color: Sample | null = null;
          for (const face of FACES) {
            const dx = x - face.ox;
            const dy = y - face.oy;
            const s = (dx * face.by - dy * face.bx) / face.det;
            const t = (face.ax * dy - face.ay * dx) / face.det;
            const eps = 1e-6;
            if (s < -eps || s > 1 + eps || t < -eps || t > 1 + eps) continue;
            const sc = clamp01(s);
            const tc = clamp01(t);
            const uu = face.flipU ? 1 - sc : sc;
            color = sampleFace(model, face.face, uu, tc, face.shade, getTexture);
            break;
          }

          if (color && color.a > 0) {
            sumR += color.r * color.a;
            sumG += color.g * color.a;
            sumB += color.b * color.a;
            sumA += color.a;
          }
        }
      }

      const idx = (py * ICON_SIZE + px) * 4;
      const alpha = sumA / samplesPerPixel;
      if (sumA > 0) {
        outData[idx] = Math.round(clamp01(sumR / sumA) * 255);
        outData[idx + 1] = Math.round(clamp01(sumG / sumA) * 255);
        outData[idx + 2] = Math.round(clamp01(sumB / sumA) * 255);
        outData[idx + 3] = Math.round(clamp01(alpha) * 255);
      }
    }
  }

  ctx.putImageData(out, 0, 0);
  return canvas;
}

let blockModelsCache: Promise<BlockModelsMap> | null = null;

export function loadBlockModels(): Promise<BlockModelsMap> {
  if (!blockModelsCache) {
    blockModelsCache = fetch('/mc-ui/block-models.json')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<BlockModelsMap>;
      })
      .catch((error) => {
        blockModelsCache = null;
        throw error;
      });
  }
  return blockModelsCache;
}
