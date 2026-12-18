import { getImage, DEFAULT_ALEX_SKIN, DEFAULT_STEVE_SKIN } from './assets';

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

function buildCubeGeometry(cube: CubeDef, partMatrix: Mat4): CubeGeometry {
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
    return { x: outX, y: outY, z: outZ, u: u / TEXTURE_SIZE, v: v / TEXTURE_SIZE };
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
  /** Render target scale relative to logical 1x pixels. */
  resolution: number;
  /** Internal supersampling factor. Defaults to 2. */
  supersample?: number;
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
  const applyChild = (child: PartDef, parentMatrix: Mat4, rotation: Mat4) => {
    const local = chain(
      translate(child.pivot[0] / 16, child.pivot[1] / 16, child.pivot[2] / 16),
      rotation,
    );
    const matrix = mul(parentMatrix, local);
    cubeMatrices.set(child, { matrix });
    for (const grandchild of child.children ?? []) {
      cubeMatrices.set(grandchild, { matrix });
    }
  };
  applyChild(head, base, headRot);
  applyChild(body, base, identityRot);
  applyChild(rightArm, base, rightArmRot);
  applyChild(leftArm, base, leftArmRot);
  applyChild(rightLeg, base, rightLegRot);
  applyChild(leftLeg, base, leftLegRot);

  // Gather faces.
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
  const skinPixels = skin.data;
  const skinW = skin.width;

  const addFragment = (px: number, py: number, z: number, r: number, g: number, b: number, a: number) => {
    const p = py * W + px;
    const idx = fragZ.length;
    fragZ.push(z);
    fragR.push(r);
    fragG.push(g);
    fragB.push(b);
    fragA.push(a);
    nextIdx.push(headPtr[p]);
    headPtr[p] = idx;
  };

  const sampleSkin = (u: number, v: number, light: number) => {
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

  // Rasterise every triangle without backface culling; depth sorting per pixel
  // handles occlusion and translucent overlay layers.
  for (const { face, light } of faces) {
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
          const sample = sampleSkin(u, vv, light);
          if (!sample) continue;
          const z = w0 * a.z + w1 * b.z + w2 * c.z;
          addFragment(px, py, z, sample.r, sample.g, sample.b, sample.a);
        }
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
            pr = fragR[f] * fa + pr * inv;
            pg = fragG[f] * fa + pg * inv;
            pb = fragB[f] * fa + pb * inv;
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
