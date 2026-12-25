import {
  getImage,
  DEFAULT_ALEX_SKIN,
  DEFAULT_STEVE_SKIN,
  ARMOR_GLINT_TEXTURE,
  ARMOR_MATERIALS,
  armorOverlayTexture,
  armorTexture,
  type ArmorMaterial,
} from './assets';

export const PLAYER_BOX = { x: 26, y: 8, width: 49, height: 70 } as const;
export const PLAYER_ANCHOR_DEFAULT = { x: 50.5, y: 43 } as const;

/* ------------------------------------------------------------------ */
/* Small row-major 4x4 matrix helpers                                  */
/* ------------------------------------------------------------------ */

type Mat4 = number[];

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function mul(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      out[r * 4 + c] =
        a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + a[r * 4 + 3] * b[12 + c];
    }
  }
  return out;
}

function chain(...matrices: Mat4[]): Mat4 {
  let out = matrices[0] ?? IDENTITY;
  for (let i = 1; i < matrices.length; i++) out = mul(out, matrices[i]);
  return out;
}

const translate = (x: number, y: number, z: number): Mat4 => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
const scale = (x: number, y: number, z: number): Mat4 => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
const rotX = (angle: number): Mat4 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
};
const rotY = (angle: number): Mat4 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1];
};
const rotZ = (angle: number): Mat4 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};

const DEG = Math.PI / 180;

/* ------------------------------------------------------------------ */
/* Skin decoding (including legacy 64x32 conversion)                   */
/* ------------------------------------------------------------------ */

const skinCache = new WeakMap<HTMLImageElement, ImageData | null>();

function copyRectLegacy(
  data: Uint8ClampedArray,
  sx: number,
  sy: number,
  offsetX: number,
  offsetY: number,
  width: number,
  height: number,
  swapX: boolean,
) {
  const dx0 = sx + offsetX;
  const dy0 = sy + offsetY;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dstX = dx0 + (swapX ? width - 1 - x : x);
      const dstY = dy0 + y;
      if (dstX < 0 || dstX >= 64 || dstY < 0 || dstY >= 64) continue;
      const srcIdx = ((sy + y) * 64 + (sx + x)) * 4;
      const dstIdx = (dstY * 64 + dstX) * 4;
      data[dstIdx] = data[srcIdx];
      data[dstIdx + 1] = data[srcIdx + 1];
      data[dstIdx + 2] = data[srcIdx + 2];
      data[dstIdx + 3] = data[srcIdx + 3];
    }
  }
}

function setNoAlpha(data: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number) {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      data[(y * 64 + x) * 4 + 3] = 255;
    }
  }
}

function notchTransparencyHack(data: Uint8ClampedArray) {
  let allOpaque = true;
  for (let y = 0; y < 32 && allOpaque; y++) {
    for (let x = 32; x < 64; x++) {
      if (data[(y * 64 + x) * 4 + 3] < 128) {
        allOpaque = false;
        break;
      }
    }
  }
  if (!allOpaque) return;
  for (let y = 0; y < 32; y++) {
    for (let x = 32; x < 64; x++) {
      data[(y * 64 + x) * 4 + 3] = 0;
    }
  }
}

function prepareSkin(img: HTMLImageElement): ImageData | null {
  const cached = skinCache.get(img);
  if (cached !== undefined) return cached;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w !== 64 || (h !== 64 && h !== 32)) {
    skinCache.set(img, null);
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      skinCache.set(img, null);
      return null;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, 64, 64);
    const data = imageData.data;

    if (h === 32) {
      // Clear the unused bottom half (already transparent after drawImage on a fresh canvas).
      for (let i = (32 * 64) * 4; i < data.length; i++) data[i] = 0;
      copyRectLegacy(data, 4, 16, 16, 32, 4, 4, true);
      copyRectLegacy(data, 8, 16, 16, 32, 4, 4, true);
      copyRectLegacy(data, 0, 20, 24, 32, 4, 12, true);
      copyRectLegacy(data, 4, 20, 16, 32, 4, 12, true);
      copyRectLegacy(data, 8, 20, 8, 32, 4, 12, true);
      copyRectLegacy(data, 12, 20, 16, 32, 4, 12, true);
      copyRectLegacy(data, 44, 16, -8, 32, 4, 4, true);
      copyRectLegacy(data, 48, 16, -8, 32, 4, 4, true);
      copyRectLegacy(data, 40, 20, 0, 32, 4, 12, true);
      copyRectLegacy(data, 44, 20, -8, 32, 4, 12, true);
      copyRectLegacy(data, 48, 20, -16, 32, 4, 12, true);
      copyRectLegacy(data, 52, 20, -8, 32, 4, 12, true);
    }

    setNoAlpha(data, 0, 0, 32, 16);
    if (h === 32) notchTransparencyHack(data);
    setNoAlpha(data, 0, 16, 64, 32);
    setNoAlpha(data, 16, 48, 48, 64);

    skinCache.set(img, imageData);
    return imageData;
  } catch {
    skinCache.set(img, null);
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Armor textures + glint decoding                                     */
/* ------------------------------------------------------------------ */

interface TextureBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const textureBufferCache = new WeakMap<HTMLImageElement, TextureBuffer | null>();

function prepareTexture(img: HTMLImageElement): TextureBuffer | null {
  const cached = textureBufferCache.get(img);
  if (cached !== undefined) return cached;
  const width = img.naturalWidth;
  const height = img.naturalHeight;
  if (width <= 0 || height <= 0) {
    textureBufferCache.set(img, null);
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      textureBufferCache.set(img, null);
      return null;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, width, height);
    const buffer = { data: imageData.data, width, height };
    textureBufferCache.set(img, buffer);
    return buffer;
  } catch {
    textureBufferCache.set(img, null);
    return null;
  }
}

interface ArmorTextureSet {
  base: TextureBuffer;
  overlay: TextureBuffer | null;
  tint: [number, number, number] | null;
}

type ArmorSlotKind = 'helmet' | 'chestplate' | 'leggings' | 'boots';
type BodyPartName = 'head' | 'body' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg';

const ARMOR_SLOT_SUFFIXES = ['_helmet', '_chestplate', '_leggings', '_boots'] as const;
const ARMOR_SLOT_KINDS: ArmorSlotKind[] = ['helmet', 'chestplate', 'leggings', 'boots'];
const LEATHER_DYE: [number, number, number] = [160, 101, 64];

interface ArmorPiece {
  kind: ArmorSlotKind;
  material: ArmorMaterial;
  leggings: boolean;
}

/** Maps an inventory armor-slot item path to a wearable armor piece. */
function armorPieceForSlot(itemPath: string | null | undefined, slotIndex: number): ArmorPiece | null {
  if (!itemPath) return null;
  const clean = itemPath.split(/[?#]/)[0];
  const filename = clean.slice(clean.lastIndexOf('/') + 1);
  if (!filename.endsWith('.png')) return null;
  const id = filename.slice(0, -4);
  if (slotIndex === 0 && id === 'turtle_helmet') {
    return { kind: 'helmet', material: 'turtle_scute', leggings: false };
  }
  const suffix = ARMOR_SLOT_SUFFIXES[slotIndex];
  if (!suffix || !id.endsWith(suffix)) return null;
  let material = id.slice(0, -suffix.length);
  if (material === 'golden') material = 'gold';
  if (!(ARMOR_MATERIALS as readonly string[]).includes(material)) return null;
  return {
    kind: ARMOR_SLOT_KINDS[slotIndex],
    material: material as ArmorMaterial,
    leggings: slotIndex === 2,
  };
}

/** Armor cubes from HumanoidModel.createArmorMeshSet (26.3). */
function armorPartCubes(kind: ArmorSlotKind): { part: BodyPartName; cube: CubeDef }[] {
  const head: CubeDef = {
    texX: 0,
    texY: 0,
    minX: -4,
    minY: -8,
    minZ: -4,
    width: 8,
    height: 8,
    depth: 8,
    grow: 1,
  };
  const hat: CubeDef = {
    texX: 32,
    texY: 0,
    minX: -4,
    minY: -8,
    minZ: -4,
    width: 8,
    height: 8,
    depth: 8,
    grow: 1.5,
  };
  const body = (grow: number): CubeDef => ({
    texX: 16,
    texY: 16,
    minX: -4,
    minY: 0,
    minZ: -2,
    width: 8,
    height: 12,
    depth: 4,
    grow,
  });
  const rightArm: CubeDef = {
    texX: 40,
    texY: 16,
    minX: -3,
    minY: -2,
    minZ: -2,
    width: 4,
    height: 12,
    depth: 4,
    grow: 1,
  };
  const leftArm: CubeDef = { ...rightArm, minX: -1, mirror: true };
  const rightLeg = (grow: number): CubeDef => ({
    texX: 0,
    texY: 16,
    minX: -2,
    minY: 0,
    minZ: -2,
    width: 4,
    height: 12,
    depth: 4,
    grow,
  });
  const leftLeg = (grow: number): CubeDef => ({ ...rightLeg(grow), mirror: true });

  switch (kind) {
    case 'helmet':
      return [
        { part: 'head', cube: head },
        { part: 'head', cube: hat },
      ];
    case 'chestplate':
      return [
        { part: 'body', cube: body(1) },
        { part: 'rightArm', cube: rightArm },
        { part: 'leftArm', cube: leftArm },
      ];
    case 'leggings':
      return [
        { part: 'body', cube: body(0.5) },
        { part: 'rightLeg', cube: rightLeg(0.4) },
        { part: 'leftLeg', cube: leftLeg(0.4) },
      ];
    case 'boots':
      return [
        { part: 'rightLeg', cube: rightLeg(0.9) },
        { part: 'leftLeg', cube: leftLeg(0.9) },
      ];
  }
}

function parseHexRgb(color: string, fallback: [number, number, number]): [number, number, number] {
  let hex = color.trim().replace(/^#/, '');
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  const num = parseInt(hex, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

interface GlintSettings {
  buffer: TextureBuffer;
  tint: [number, number, number];
  intensity: number;
}

const GLINT_PEAK = 164;

function wrapUnit(value: number): number {
  const wrapped = value % 1;
  return wrapped < 0 ? wrapped + 1 : wrapped;
}

/** Samples the tileable armor glint texture with wrap-around and returns 0..1 brightness. */
function sampleGlintPattern(glint: GlintSettings, u: number, v: number): number {
  const buffer = glint.buffer;
  const gu = wrapUnit(u * 2.4 + v * 1.3 + 0.12);
  const gv = wrapUnit(v * 2.4 - u * 1.3 + 0.37);
  const fx = gu * buffer.width - 0.5;
  const fy = gv * buffer.height - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const wx0 = ((x0 % buffer.width) + buffer.width) % buffer.width;
  const wx1 = ((x1 % buffer.width) + buffer.width) % buffer.width;
  const wy0 = ((y0 % buffer.height) + buffer.height) % buffer.height;
  const wy1 = ((y1 % buffer.height) + buffer.height) % buffer.height;
  const brightness = (x: number, y: number) => {
    const idx = (y * buffer.width + x) * 4;
    const peak = Math.max(buffer.data[idx], buffer.data[idx + 1], buffer.data[idx + 2]);
    return Math.min(1, peak / GLINT_PEAK);
  };
  const top = brightness(wx0, wy0) * (1 - tx) + brightness(wx1, wy0) * tx;
  const bottom = brightness(wx0, wy1) * (1 - tx) + brightness(wx1, wy1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/* ------------------------------------------------------------------ */
/* Player model geometry (26.3 PlayerModel / HumanoidModel)            */
/* ------------------------------------------------------------------ */

interface CubeDef {
  texX: number;
  texY: number;
  minX: number;
  minY: number;
  minZ: number;
  width: number;
  height: number;
  depth: number;
  grow: number;
  /** Mirrors the horizontal texture mapping like CubeListBuilder.mirror(). */
  mirror?: boolean;
}

interface PartDef {
  pivot: [number, number, number];
  cubes: CubeDef[];
  children?: PartDef[];
}

function partForModel(slim: boolean): PartDef {
  const overlay = 0.25;
  const rightArmCube: CubeDef = {
    texX: 40,
    texY: 16,
    minX: slim ? -2 : -3,
    minY: -2,
    minZ: -2,
    width: slim ? 3 : 4,
    height: 12,
    depth: 4,
    grow: 0,
  };
  const leftArmCube: CubeDef = {
    texX: 32,
    texY: 48,
    minX: -1,
    minY: -2,
    minZ: -2,
    width: slim ? 3 : 4,
    height: 12,
    depth: 4,
    grow: 0,
  };
  return {
    pivot: [0, 0, 0],
    cubes: [],
    children: [
      {
        pivot: [0, 0, 0],
        cubes: [
          { texX: 0, texY: 0, minX: -4, minY: -8, minZ: -4, width: 8, height: 8, depth: 8, grow: 0 },
        ],
        children: [
          {
            pivot: [0, 0, 0],
            cubes: [
              { texX: 32, texY: 0, minX: -4, minY: -8, minZ: -4, width: 8, height: 8, depth: 8, grow: 0.5 },
            ],
          },
        ],
      },
      {
        pivot: [0, 0, 0],
        cubes: [
          { texX: 16, texY: 16, minX: -4, minY: 0, minZ: -2, width: 8, height: 12, depth: 4, grow: 0 },
        ],
        children: [
          {
            pivot: [0, 0, 0],
            cubes: [
              { texX: 16, texY: 32, minX: -4, minY: 0, minZ: -2, width: 8, height: 12, depth: 4, grow: overlay },
            ],
          },
        ],
      },
      {
        pivot: [-5, 2, 0],
        cubes: [rightArmCube],
        children: [
          {
            pivot: [0, 0, 0],
            cubes: [
              {
                texX: 40,
                texY: 32,
                minX: rightArmCube.minX,
                minY: -2,
                minZ: -2,
                width: rightArmCube.width,
                height: 12,
                depth: 4,
                grow: overlay,
              },
            ],
          },
        ],
      },
      {
        pivot: [5, 2, 0],
        cubes: [leftArmCube],
        children: [
          {
            pivot: [0, 0, 0],
            cubes: [
              {
                texX: 48,
                texY: 48,
                minX: -1,
                minY: -2,
                minZ: -2,
                width: leftArmCube.width,
                height: 12,
                depth: 4,
                grow: overlay,
              },
            ],
          },
        ],
      },
      {
        pivot: [-1.9, 12, 0],
        cubes: [{ texX: 0, texY: 16, minX: -2, minY: 0, minZ: -2, width: 4, height: 12, depth: 4, grow: 0 }],
        children: [
          {
            pivot: [0, 0, 0],
            cubes: [
              { texX: 0, texY: 32, minX: -2, minY: 0, minZ: -2, width: 4, height: 12, depth: 4, grow: overlay },
            ],
          },
        ],
      },
      {
        pivot: [1.9, 12, 0],
        cubes: [{ texX: 16, texY: 48, minX: -2, minY: 0, minZ: -2, width: 4, height: 12, depth: 4, grow: 0 }],
        children: [
          {
            pivot: [0, 0, 0],
            cubes: [
              { texX: 0, texY: 48, minX: -2, minY: 0, minZ: -2, width: 4, height: 12, depth: 4, grow: overlay },
            ],
          },
        ],
      },
    ],
  };
}

interface FaceGeometry {
  verts: { x: number; y: number; z: number; u: number; v: number }[];
  normal: [number, number, number];
}

interface CubeGeometry {
  faces: FaceGeometry[];
  normalMatrix: Mat4;
}

const TEXTURE_SIZE = 64;

function buildCubeGeometry(
  cube: CubeDef,
  partMatrix: Mat4,
  textureWidth = 64,
  textureHeight = 64,
): CubeGeometry {
  const { texX, texY, width, height, depth, grow } = cube;
  let minX = cube.minX;
  let minY = cube.minY;
  let minZ = cube.minZ;
  let maxX = cube.minX + width;
  let maxY = cube.minY + height;
  let maxZ = cube.minZ + depth;
  minX -= grow;
  minY -= grow;
  minZ -= grow;
  maxX += grow;
  maxY += grow;
  maxZ += grow;
  if (cube.mirror) {
    const swap = minX;
    minX = maxX;
    maxX = swap;
  }

  const t0 = [minX, minY, minZ];
  const t1 = [maxX, minY, minZ];
  const t2 = [maxX, maxY, minZ];
  const t3 = [minX, maxY, minZ];
  const l0 = [minX, minY, maxZ];
  const l1 = [maxX, minY, maxZ];
  const l2 = [maxX, maxY, maxZ];
  const l3 = [minX, maxY, maxZ];

  const u0 = texX;
  const u1 = texX + depth;
  const u2 = texX + depth + width;
  const u22 = texX + depth + width + width;
  const u3 = texX + depth + width + depth;
  const u4 = texX + depth + width + depth + width;
  const v0 = texY;
  const v1 = texY + depth;
  const v2 = texY + depth + height;

  const transformPoint = (p: number[], u: number, v: number) => {
    const x = p[0] / 16;
    const y = p[1] / 16;
    const z = p[2] / 16;
    const outX = partMatrix[0] * x + partMatrix[1] * y + partMatrix[2] * z + partMatrix[3];
    const outY = partMatrix[4] * x + partMatrix[5] * y + partMatrix[6] * z + partMatrix[7];
    const outZ = partMatrix[8] * x + partMatrix[9] * y + partMatrix[10] * z + partMatrix[11];
    return { x: outX, y: outY, z: outZ, u: u / textureWidth, v: v / textureHeight };
  };

  const makeFace = (
    corners: number[][],
    uArg0: number,
    vArg0: number,
    uArg1: number,
    vArg1: number,
    normal: [number, number, number],
  ): FaceGeometry => ({
    verts: [
      transformPoint(corners[0], uArg1, vArg0),
      transformPoint(corners[1], uArg0, vArg0),
      transformPoint(corners[2], uArg0, vArg1),
      transformPoint(corners[3], uArg1, vArg1),
    ],
    normal,
  });

  return {
    faces: [
      // DOWN
      makeFace([l1, l0, t0, t1], u1, v0, u2, v1, [0, -1, 0]),
      // UP
      makeFace([t2, t3, l3, l2], u2, v1, u22, v0, [0, 1, 0]),
      // WEST
      makeFace([t0, l0, l3, t3], u0, v1, u1, v2, [-1, 0, 0]),
      // NORTH
      makeFace([t1, t0, t3, t2], u1, v1, u2, v2, [0, 0, -1]),
      // EAST
      makeFace([l1, t1, t2, l2], u2, v1, u3, v2, [1, 0, 0]),
      // SOUTH
      makeFace([l0, l1, l2, l3], u3, v1, u4, v2, [0, 0, 1]),
    ],
    normalMatrix: partMatrix,
  };
}

/* ------------------------------------------------------------------ */
/* Rasteriser                                                          */
/* ------------------------------------------------------------------ */

const L0_RAW = [0.2, -1, 1];
const L1_RAW = [-0.2, -1, 0];
const norm3 = (v: number[]) => {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
};
const L0 = norm3(L0_RAW);
const L1 = norm3(L1_RAW);

function transformNormal(m: Mat4, n: number[]): number[] {
  const x = m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
  const y = m[4] * n[0] + m[5] * n[1] + m[6] * n[2];
  const z = m[8] * n[0] + m[9] * n[1] + m[10] * n[2];
  return norm3([x, y, z]);
}

function lightFactor(normal: [number, number, number], normalMat: Mat4): number {
  const n = transformNormal(normalMat, normal);
  const d0 = Math.max(0, n[0] * L0[0] + n[1] * L0[1] + n[2] * L0[2]);
  const d1 = Math.max(0, n[0] * L1[0] + n[1] * L1[1] + n[2] * L1[2]);
  return Math.min(1, (d0 + d1) * 0.6 + 0.4);
}

export interface PlayerRenderParams {
  /** Look target on the inventory canvas (x: 0..176, y: 0..166). */
  lookX: number;
  lookY: number;
  slim: boolean;
  skinSrc?: string | null;
  /** Item paths for the helmet, chestplate, leggings and boots slots. */
  armorItems?: (string | null)[];
  enchantGlint?: boolean;
  glintIntensity?: number;
  glintColor?: string;
  /** Render target scale relative to logical 1x pixels. */
  resolution: number;
  /** Internal supersampling factor. Defaults to 2. */
  supersample?: number;
}

interface SampleResult {
  r: number;
  g: number;
  b: number;
  a: number;
  gr?: number;
  gg?: number;
  gb?: number;
}

/**
 * Renders the inventory player preview (26.3 AvatarRenderer / PictureInPicture)
 * into a canvas of PLAYER_BOX.width * resolution by PLAYER_BOX.height * resolution.
 */
export function renderInventoryPlayerCanvas(params: PlayerRenderParams): HTMLCanvasElement {
  const { lookX, lookY, slim, resolution } = params;
  const ss = params.supersample ?? 2;
  const outW = Math.max(1, Math.round(PLAYER_BOX.width * resolution));
  const outH = Math.max(1, Math.round(PLAYER_BOX.height * resolution));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const skinSrc = params.skinSrc || (slim ? DEFAULT_ALEX_SKIN : DEFAULT_STEVE_SKIN);
  const skinImg = getImage(skinSrc) ?? getImage(slim ? DEFAULT_ALEX_SKIN : DEFAULT_STEVE_SKIN);
  const skin = skinImg ? prepareSkin(skinImg) : null;
  if (!skinImg || !skin) return canvas;

  const W = outW * ss;
  const H = outH * ss;
  const centerX = (PLAYER_BOX.x + PLAYER_BOX.x + PLAYER_BOX.width) / 2; // 50.5
  const centerY = (PLAYER_BOX.y + PLAYER_BOX.y + PLAYER_BOX.height) / 2; // 43
  const xAngle = Math.atan((centerX - lookX) / 40);
  const yAngle = Math.atan((centerY - lookY) / 40);
  const bodyRot = 180 + xAngle * 20;
  const headYRotDeg = xAngle * 20;
  const headXRotDeg = -yAngle * 20;
  const tiltDeg = yAngle * 20;

  const pipScale = 30 * resolution * ss;

  const base = chain(
    translate(W / 2, H / 2, 0),
    scale(pipScale, pipScale, -pipScale),
    translate(0, 0.9625, 0),
    rotZ(Math.PI),
    rotX(tiltDeg * DEG),
    rotY((180 - bodyRot) * DEG),
    scale(-1, -1, 1),
    scale(0.9375, 0.9375, 0.9375),
    translate(0, -1.501, 0),
  );

  // Part hierarchy. Rotations mirror HumonoidModel.setupAnim at ageInTicks = 0.
  const headRot = chain(rotZ(0), rotY(headYRotDeg * DEG), rotX(headXRotDeg * DEG));
  const rightArmRot = chain(rotZ(0.1), rotY(0), rotX(0));
  const leftArmRot = chain(rotZ(-0.1), rotY(0), rotX(0));
  const rightLegRot = chain(rotZ(0.005), rotY(0.005), rotX(0));
  const leftLegRot = chain(rotZ(-0.005), rotY(-0.005), rotX(0));
  const identityRot = chain(rotZ(0), rotY(0), rotX(0));

  // Assign semantic names to children based on order in the tree.
  const cubeMatrices = new Map<PartDef, { matrix: Mat4 }>();
  const root = partForModel(slim);
  // Root
  cubeMatrices.set(root, { matrix: base });
  const [head, body, rightArm, leftArm, rightLeg, leftLeg] = root.children!;
  const partMatrices = {} as Record<BodyPartName, Mat4>;
  const applyChild = (name: BodyPartName, child: PartDef, parentMatrix: Mat4, rotation: Mat4) => {
    const local = chain(
      translate(child.pivot[0] / 16, child.pivot[1] / 16, child.pivot[2] / 16),
      rotation,
    );
    const matrix = mul(parentMatrix, local);
    partMatrices[name] = matrix;
    cubeMatrices.set(child, { matrix });
    for (const grandchild of child.children ?? []) {
      cubeMatrices.set(grandchild, { matrix });
    }
  };
  applyChild('head', head, base, headRot);
  applyChild('body', body, base, identityRot);
  applyChild('rightArm', rightArm, base, rightArmRot);
  applyChild('leftArm', leftArm, base, leftArmRot);
  applyChild('rightLeg', rightLeg, base, rightLegRot);
  applyChild('leftLeg', leftLeg, base, leftLegRot);

  // Gather skin faces.
  const faces: { face: FaceGeometry; normalMat: Mat4; light: number }[] = [];
  const visit = (def: PartDef) => {
    const info = cubeMatrices.get(def);
    if (!info) return;
    for (const cube of def.cubes) {
      const geo = buildCubeGeometry(cube, info.matrix);
      for (const face of geo.faces) {
        faces.push({ face, normalMat: geo.normalMatrix, light: lightFactor(face.normal, geo.normalMatrix) });
      }
    }
    for (const child of def.children ?? []) visit(child);
  };
  visit(root);

  // Armor textures from the equipment slots.
  const armorTextureCache = new Map<string, ArmorTextureSet | null>();
  const getArmorTextureSet = (material: ArmorMaterial, leggings: boolean): ArmorTextureSet | null => {
    const key = `${leggings ? 'leggings' : 'humanoid'}:${material}`;
    const cached = armorTextureCache.get(key);
    if (cached !== undefined) return cached;
    const baseImg = getImage(armorTexture(material, leggings));
    const base = baseImg ? prepareTexture(baseImg) : null;
    if (!base) {
      armorTextureCache.set(key, null);
      return null;
    }
    let overlay: TextureBuffer | null = null;
    if (material === 'leather') {
      const overlayImg = getImage(armorOverlayTexture(leggings));
      overlay = overlayImg ? prepareTexture(overlayImg) : null;
    }
    const set: ArmorTextureSet = {
      base,
      overlay,
      tint: material === 'leather' ? LEATHER_DYE : null,
    };
    armorTextureCache.set(key, set);
    return set;
  };

  const glintIntensity = Math.min(1, Math.max(0, (params.glintIntensity ?? 70) / 100));
  let glintSettings: GlintSettings | null = null;
  if (params.enchantGlint && glintIntensity > 0) {
    const glintImg = getImage(ARMOR_GLINT_TEXTURE);
    const glintBuffer = glintImg ? prepareTexture(glintImg) : null;
    if (glintBuffer) {
      glintSettings = {
        buffer: glintBuffer,
        tint: parseHexRgb(params.glintColor ?? '#C9A0FF', [201, 160, 255]),
        intensity: glintIntensity,
      };
    }
  }

  const armorPieces: ArmorPiece[] = [];
  (params.armorItems ?? []).forEach((itemPath, slotIndex) => {
    const piece = armorPieceForSlot(itemPath, slotIndex);
    if (piece) armorPieces.push(piece);
  });

  const makeArmorSampler = (set: ArmorTextureSet, glint: GlintSettings | null) => {
    const sampleBuffer = (buffer: TextureBuffer, u: number, v: number) => {
      let sx = Math.floor(u * buffer.width);
      let sy = Math.floor(v * buffer.height);
      sx = sx < 0 ? 0 : sx >= buffer.width ? buffer.width - 1 : sx;
      sy = sy < 0 ? 0 : sy >= buffer.height ? buffer.height - 1 : sy;
      const idx = (sy * buffer.width + sx) * 4;
      return {
        r: buffer.data[idx],
        g: buffer.data[idx + 1],
        b: buffer.data[idx + 2],
        a: buffer.data[idx + 3],
      };
    };
    return (u: number, v: number, light: number): SampleResult | null => {
      const basePixel = sampleBuffer(set.base, u, v);
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (basePixel.a > 0) {
        r = basePixel.r;
        g = basePixel.g;
        b = basePixel.b;
        if (set.tint) {
          r = (r * set.tint[0]) / 255;
          g = (g * set.tint[1]) / 255;
          b = (b * set.tint[2]) / 255;
        }
        a = basePixel.a / 255;
      }
      if (set.overlay) {
        const overlayPixel = sampleBuffer(set.overlay, u, v);
        const overlayA = overlayPixel.a / 255;
        if (overlayA > 0) {
          if (a <= 0) {
            r = overlayPixel.r;
            g = overlayPixel.g;
            b = overlayPixel.b;
            a = overlayA;
          } else {
            const outA = overlayA + a * (1 - overlayA);
            r = (overlayPixel.r * overlayA + r * a * (1 - overlayA)) / outA;
            g = (overlayPixel.g * overlayA + g * a * (1 - overlayA)) / outA;
            b = (overlayPixel.b * overlayA + b * a * (1 - overlayA)) / outA;
            a = outA;
          }
        }
      }
      if (a <= 0) return null;
      let gr = 0;
      let gg = 0;
      let gb = 0;
      if (glint) {
        const pattern = sampleGlintPattern(glint, u, v);
        const strength = pattern * glint.intensity * (0.35 + 0.65 * light);
        gr = (glint.tint[0] / 255) * strength;
        gg = (glint.tint[1] / 255) * strength;
        gb = (glint.tint[2] / 255) * strength;
      }
      return {
        r: (r / 255) * light,
        g: (g / 255) * light,
        b: (b / 255) * light,
        a,
        gr,
        gg,
        gb,
      };
    };
  };

  // Fragment buckets.
  const pixelCount = W * H;
  const headPtr = new Int32Array(pixelCount);
  headPtr.fill(-1);
  const nextIdx: number[] = [];
  const fragZ: number[] = [];
  const fragR: number[] = [];
  const fragG: number[] = [];
  const fragB: number[] = [];
  const fragA: number[] = [];
  const fragGR: number[] = [];
  const fragGG: number[] = [];
  const fragGB: number[] = [];
  const skinPixels = skin.data;
  const skinW = skin.width;

  const addFragment = (
    px: number,
    py: number,
    z: number,
    r: number,
    g: number,
    b: number,
    a: number,
    gr = 0,
    gg = 0,
    gb = 0,
  ) => {
    const p = py * W + px;
    const idx = fragZ.length;
    fragZ.push(z);
    fragR.push(r);
    fragG.push(g);
    fragB.push(b);
    fragA.push(a);
    fragGR.push(gr);
    fragGG.push(gg);
    fragGB.push(gb);
    nextIdx.push(headPtr[p]);
    headPtr[p] = idx;
  };

  const sampleSkin = (u: number, v: number, light: number): SampleResult | null => {
    let sx = Math.floor(u * TEXTURE_SIZE);
    let sy = Math.floor(v * TEXTURE_SIZE);
    sx = sx < 0 ? 0 : sx > 63 ? 63 : sx;
    sy = sy < 0 ? 0 : sy > 63 ? 63 : sy;
    const idx = (sy * skinW + sx) * 4;
    const a = skinPixels[idx + 3] / 255;
    if (a <= 0) return null;
    return {
      r: (skinPixels[idx] / 255) * light,
      g: (skinPixels[idx + 1] / 255) * light,
      b: (skinPixels[idx + 2] / 255) * light,
      a,
    };
  };

  const rasterizeFace = (
    face: FaceGeometry,
    light: number,
    sample: (u: number, v: number, light: number) => SampleResult | null,
  ) => {
    const v = face.verts;
    const triangles: [number, number, number][] = [
      [0, 1, 2],
      [0, 2, 3],
    ];
    for (const [ia, ib, ic] of triangles) {
      const a = v[ia];
      const b = v[ib];
      const c = v[ic];
      const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
      const maxX = Math.min(W - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
      const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
      const maxY = Math.min(H - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
      if (minX > maxX || minY > maxY) continue;
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (Math.abs(area) < 1e-10) continue;
      const invArea = 1 / area;
      for (let py = minY; py <= maxY; py++) {
        const y = py + 0.5;
        for (let px = minX; px <= maxX; px++) {
          const x = px + 0.5;
          const w0 = ((b.x - x) * (c.y - y) - (c.x - x) * (b.y - y)) * invArea;
          const w1 = ((c.x - x) * (a.y - y) - (a.x - x) * (c.y - y)) * invArea;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue;
          const u = w0 * a.u + w1 * b.u + w2 * c.u;
          const vv = w0 * a.v + w1 * b.v + w2 * c.v;
          const sampleResult = sample(u, vv, light);
          if (!sampleResult) continue;
          const z = w0 * a.z + w1 * b.z + w2 * c.z;
          addFragment(
            px,
            py,
            z,
            sampleResult.r,
            sampleResult.g,
            sampleResult.b,
            sampleResult.a,
            sampleResult.gr ?? 0,
            sampleResult.gg ?? 0,
            sampleResult.gb ?? 0,
          );
        }
      }
    }
  };

  // Rasterise every triangle without backface culling; depth sorting per pixel
  // handles occlusion and translucent overlay layers.
  for (const { face, light } of faces) {
    rasterizeFace(face, light, sampleSkin);
  }

  // Armor layers use 64x32 equipment textures and the HumanoidModel armor mesh.
  for (const piece of armorPieces) {
    const textureSet = getArmorTextureSet(piece.material, piece.leggings);
    if (!textureSet) continue;
    const sampler = makeArmorSampler(textureSet, glintSettings);
    for (const { part, cube } of armorPartCubes(piece.kind)) {
      const geo = buildCubeGeometry(cube, partMatrices[part], 64, 32);
      for (const face of geo.faces) {
        rasterizeFace(face, lightFactor(face.normal, geo.normalMatrix), sampler);
      }
    }
  }

  // Resolve each internal pixel and downsample.
  const out = ctx.createImageData(outW, outH);
  const outData = out.data;
  const invSamples = 1 / (ss * ss);
  const sorted: number[] = [];

  for (let oy = 0; oy < outH; oy++) {
    for (let ox = 0; ox < outW; ox++) {
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;
      for (let sy = 0; sy < ss; sy++) {
        const py = oy * ss + sy;
        for (let sx = 0; sx < ss; sx++) {
          const px = ox * ss + sx;
          let idx = headPtr[py * W + px];
          if (idx === -1) continue;
          sorted.length = 0;
          while (idx !== -1) {
            sorted.push(idx);
            idx = nextIdx[idx];
          }
          if (sorted.length > 1) sorted.sort((l, r) => fragZ[l] - fragZ[r]);
          let pr = 0;
          let pg = 0;
          let pb = 0;
          let pa = 0;
          for (let i = 0; i < sorted.length; i++) {
            const f = sorted[i];
            const fa = fragA[f];
            const inv = 1 - fa;
            pr = (fragR[f] + fragGR[f]) * fa + pr * inv;
            pg = (fragG[f] + fragGG[f]) * fa + pg * inv;
            pb = (fragB[f] + fragGB[f]) * fa + pb * inv;
            pa = fa + pa * inv;
          }
          sumR += pr;
          sumG += pg;
          sumB += pb;
          sumA += pa;
        }
      }
      const alpha = sumA * invSamples;
      if (alpha <= 0) continue;
      const idx = (oy * outW + ox) * 4;
      outData[idx] = Math.max(0, Math.min(255, Math.round(((sumR * invSamples) / alpha) * 255)));
      outData[idx + 1] = Math.max(0, Math.min(255, Math.round(((sumG * invSamples) / alpha) * 255)));
      outData[idx + 2] = Math.max(0, Math.min(255, Math.round(((sumB * invSamples) / alpha) * 255)));
      outData[idx + 3] = Math.max(0, Math.min(255, Math.round(alpha * 255)));
    }
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
}
