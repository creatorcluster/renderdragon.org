import JSZip from 'jszip';
import {
  ARMOR_GLINT_TEXTURE,
  ARMOR_LEGGING_MATERIALS,
  ARMOR_MATERIALS,
  BOSS_BAR_COLORS,
  BOSS_BAR_STYLES,
  clearAssetOverrides,
  HUD_TEXTURE_FILES,
  loadImage,
  loadRawImage,
  PING_TEXTURE_FILES,
  SERVER_LIST_BACKGROUND,
  setAssetOverrides,
  SIGN_WOODS,
  WIDGET_TEXTURE_FILES,
} from './assets';
import {
  blockModelTextures,
  loadBlockModels,
  renderCubeIcon,
  type BlockModelsMap,
} from './blockIcon';

export interface TexturePackSummary {
  name: string;
  packFiles: number;
  uiCount: number;
  blockTextureCount: number;
  flatIconCount: number;
  cubeIconCount: number;
  changed: string[];
}

interface LoadedTexture {
  url: string;
  img: HTMLImageElement;
}

let activeBlobUrls: string[] = [];

const stripExt = (path: string) => path.replace(/\.[^./]+$/, '');

const HUD_KEYS = new Set(HUD_TEXTURE_FILES.map((file) => stripExt(file)));
const WIDGET_KEYS = new Set(WIDGET_TEXTURE_FILES.map((file) => stripExt(file)));
const PING_KEYS = new Set(PING_TEXTURE_FILES.map((file) => stripExt(file)));
const SIGN_KEYS = new Set<string>(SIGN_WOODS);
const BOSS_BAR_KEYS = new Set<string>([
  ...BOSS_BAR_COLORS.flatMap((color) => [`${color}_background`, `${color}_progress`]),
  ...BOSS_BAR_STYLES.filter((style) => style !== 'solid').map((style) => `${style}_background`),
]);
const ARMOR_KEYS = new Set<string>([
  ...ARMOR_MATERIALS,
  ...ARMOR_LEGGING_MATERIALS,
  'leather_overlay',
]);
const ARMOR_LEGGING_KEYS = new Set<string>([...ARMOR_LEGGING_MATERIALS, 'leather_overlay']);

/** Maps a pack-relative texture path (no extension) to a site logical asset URL. */
function uiLogicalKey(relKey: string): string | null {
  if (relKey === 'font/ascii') return '/mc-ui/font/ascii.png';
  if (relKey === 'font/accented') return '/mc-ui/font/accented.png';
  if (relKey === 'font/nonlatin_european') return '/mc-ui/font/nonlatin_european.png';
  if (relKey === 'gui/container/inventory') return '/mc-ui/container/inventory.png';
  if (
    relKey === 'gui/menu_background' ||
    relKey === 'gui/options_background' ||
    relKey === 'gui/light_dirt_background'
  ) {
    return SERVER_LIST_BACKGROUND;
  }
  if (relKey.startsWith('gui/signs/')) {
    const wood = relKey.slice('gui/signs/'.length);
    return SIGN_KEYS.has(wood) ? `/mc-ui/signs/${wood}.png` : null;
  }
  if (relKey.startsWith('gui/sprites/hud/')) {
    const rest = relKey.slice('gui/sprites/hud/'.length);
    return HUD_KEYS.has(rest) ? `/mc-ui/hud/${rest}.png` : null;
  }
  if (relKey.startsWith('gui/sprites/widget/')) {
    const name = relKey.slice('gui/sprites/widget/'.length);
    return WIDGET_KEYS.has(name) ? `/mc-ui/widget/${name}.png` : null;
  }
  if (relKey.startsWith('gui/sprites/server_list/')) {
    const name = relKey.slice('gui/sprites/server_list/'.length);
    return PING_KEYS.has(name) ? `/mc-ui/ping/${name}.png` : null;
  }
  if (relKey.startsWith('gui/sprites/boss_bar/')) {
    const name = relKey.slice('gui/sprites/boss_bar/'.length);
    return BOSS_BAR_KEYS.has(name) ? `/mc-ui/boss_bar/${name}.png` : null;
  }
  if (relKey === 'misc/enchanted_glint_armor') return ARMOR_GLINT_TEXTURE;
  if (relKey.startsWith('entity/equipment/humanoid_leggings/')) {
    const name = relKey.slice('entity/equipment/humanoid_leggings/'.length);
    return ARMOR_LEGGING_KEYS.has(name) ? `/mc-ui/armor/humanoid_leggings/${name}.png` : null;
  }
  if (relKey.startsWith('entity/equipment/humanoid/')) {
    const name = relKey.slice('entity/equipment/humanoid/'.length);
    return ARMOR_KEYS.has(name) ? `/mc-ui/armor/humanoid/${name}.png` : null;
  }
  return null;
}

function blobUrlFromCanvas(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Could not encode texture'));
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, 'image/png');
  });
}

/** Crops the first square frame out of an animated vertical texture strip. */
function squareFrameUrl(tex: LoadedTexture): string {
  const { img } = tex;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w === h) return tex.url;
  const frame = Math.min(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = frame;
  canvas.height = frame;
  const ctx = canvas.getContext('2d');
  if (!ctx) return tex.url;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, frame, frame, 0, 0, frame, frame);
  const dataUrl = canvas.toDataURL('image/png');
  // Encode asynchronously? Data URLs are fine here; cube icons use data URLs too.
  return dataUrl;
}

function loadBlobImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the texture image'));
    img.src = url;
  });
}

function normalizeZipPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\.?\//, '');
}

/** Extracts the texture path after `assets/minecraft/textures/` or a bare `textures/`. */
function packTexturePath(zipPath: string): string | null {
  const path = normalizeZipPath(zipPath);
  let match = path.match(/(?:^|\/)assets\/minecraft\/textures\/(.+)$/i);
  if (!match) match = path.match(/(?:^|\/)textures\/(.+)$/i);
  if (!match) return null;
  let rel = match[1];
  if (rel.startsWith('blocks/')) rel = `block/${rel.slice('blocks/'.length)}`;
  else if (rel.startsWith('items/')) rel = `item/${rel.slice('items/'.length)}`;
  return rel;
}

let flatTexCache: Promise<Record<string, string>> | null = null;
function loadFlatTextures(): Promise<Record<string, string>> {
  if (!flatTexCache) {
    flatTexCache = fetch('/mc-ui/flat-textures.json')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<Record<string, string>>;
      })
      .catch((error) => {
        flatTexCache = null;
        throw error;
      });
  }
  return flatTexCache;
}

let itemListCache: Promise<{ id: string }[]> | null = null;
function loadItemList(): Promise<{ id: string }[]> {
  if (!itemListCache) {
    itemListCache = fetch('/mc-ui/items.json')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<{ id: string }[]>;
      })
      .catch((error) => {
        itemListCache = null;
        throw error;
      });
  }
  return itemListCache;
}

function buildFlatTextureMap(
  flatTextures: Record<string, string>,
  blockModels: BlockModelsMap,
  items: { id: string }[],
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (tex: string, id: string) => {
    const list = map.get(tex);
    if (list) list.push(id);
    else map.set(tex, [id]);
  };
  for (const [id, tex] of Object.entries(flatTextures)) {
    if (blockModels[id]) continue; // cube blocks are rendered isometrically
    add(tex, id);
  }
  // Aliases for items whose renderer reuses another item's texture
  // (waxed copper variants, infested blocks).
  for (const { id } of items) {
    if (flatTextures[id] || blockModels[id]) continue;
    let base: string | null = null;
    if (id.startsWith('waxed_') && flatTextures[id.slice('waxed_'.length)]) {
      base = id.slice('waxed_'.length);
    } else if (id.startsWith('infested_') && flatTextures[id.slice('infested_'.length)]) {
      base = id.slice('infested_'.length);
    }
    if (base) add(flatTextures[base], id);
  }
  return map;
}

export async function applyTexturePack(file: File): Promise<TexturePackSummary> {
  if (!/\.zip$/i.test(file.name)) {
    throw new Error('Choose a texture pack .zip file.');
  }
  if (file.size > 64 * 1024 * 1024) {
    throw new Error('Texture pack is larger than 64 MB.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error('Could not open this zip. Is it a valid texture pack?');
  }

  const [flatTextures, blockModels, items] = await Promise.all([
    loadFlatTextures(),
    loadBlockModels(),
    loadItemList(),
  ]);
  const flatByTex = buildFlatTextureMap(flatTextures, blockModels, items);

  const cubeTexKeys = new Set<string>();
  for (const model of Object.values(blockModels)) {
    for (const tex of blockModelTextures(model)) cubeTexKeys.add(tex);
  }
  const flatTexKeys = new Set(flatByTex.keys());

  // Collect relevant PNGs from the archive.
  const entries: { relKey: string; entry: JSZip.JSZipObject }[] = [];
  let packFiles = 0;
  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    if (!/\.png$/i.test(relativePath)) return;
    const rel = packTexturePath(relativePath);
    if (!rel) return;
    packFiles += 1;
    const relKey = stripExt(rel);
    const isUi = uiLogicalKey(relKey) !== null;
    const isTexture = relKey.startsWith('block/') || relKey.startsWith('item/');
    const isNeeded = isTexture && (cubeTexKeys.has(relKey) || flatTexKeys.has(relKey));
    if (isUi || isNeeded) entries.push({ relKey, entry });
  });

  if (entries.length === 0) {
    throw new Error('This pack has no textures the generator uses.');
  }

  const newBlobUrls: string[] = [];
  const overrides = new Map<string, string>();
  const packTex = new Map<string, LoadedTexture>();
  const changed = new Set<string>();
  let uiCount = 0;

  try {
    // Decode every relevant image once.
    const loaded = await Promise.all(
      entries.map(async ({ relKey, entry }) => {
        const blob = await entry.async('blob');
        const url = URL.createObjectURL(blob);
        newBlobUrls.push(url);
        try {
          const img = await loadBlobImage(url);
          return { relKey, url, img };
        } catch {
          return null;
        }
      }),
    );

    for (const item of loaded) {
      if (!item) continue;
      const logical = uiLogicalKey(item.relKey);
      if (logical) {
        overrides.set(logical, item.url);
        uiCount += 1;
        changed.add(item.relKey);
      } else {
        packTex.set(item.relKey, { url: item.url, img: item.img });
        changed.add(item.relKey);
      }
    }

    // Block textures (used for re-rendering cube icons).
    for (const key of packTex.keys()) {
      if (key.startsWith('block/')) {
        overrides.set(`/mc-ui/block-tex/${key}.png`, packTex.get(key)!.url);
      }
    }

    // Flat item icons: override only items whose texture is in the pack.
    let flatIconCount = 0;
    const squareUrlCache = new Map<string, string>();
    for (const [texKey, itemIds] of flatByTex) {
      const tex = packTex.get(texKey);
      if (!tex) continue;
      let url = squareUrlCache.get(texKey);
      if (!url) {
        url = squareFrameUrl(tex);
        if (url !== tex.url) {
          // Crop to a square first frame so animated strips don't squash.
          if (!url.startsWith('data:')) {
            newBlobUrls.push(url);
          }
        }
        squareUrlCache.set(texKey, url);
      }
      for (const id of itemIds) {
        overrides.set(`/mc-ui/items/${id}.png`, url);
        flatIconCount += 1;
      }
    }

    // Cube blocks: re-render the isometric icon whenever any face/overlay
    // texture is provided by the pack.
    let cubeIconCount = 0;
    const defaultTexCache = new Map<string, HTMLImageElement | null>();
    for (const [id, model] of Object.entries(blockModels)) {
      const texKeys = blockModelTextures(model);
      if (!texKeys.some((key) => packTex.has(key))) continue;
      const missingDefaults = texKeys.filter((key) => !packTex.has(key) && !defaultTexCache.has(key));
      if (missingDefaults.length > 0) {
        const results = await Promise.allSettled(
          missingDefaults.map((key) => loadRawImage(`/mc-ui/block-tex/${key}.png`)),
        );
        results.forEach((result, index) => {
          const key = missingDefaults[index];
          defaultTexCache.set(key, result.status === 'fulfilled' ? result.value : null);
        });
      }
      const canvas = renderCubeIcon(model, (tex) => {
        const packed = packTex.get(tex);
        if (packed) return packed.img;
        return defaultTexCache.get(tex) ?? null;
      });
      overrides.set(`/mc-ui/items/${id}.png`, canvas.toDataURL('image/png'));
      cubeIconCount += 1;
    }

    // Swap in the new override table, then release the previous pack's URLs.
    const previousUrls = activeBlobUrls;
    activeBlobUrls = newBlobUrls;
    setAssetOverrides(overrides);
    previousUrls.forEach((url) => URL.revokeObjectURL(url));

    // Decode all overridden assets up front so the canvas renders immediately.
    await Promise.allSettled([...overrides.keys()].map((key) => loadImage(key)));

    return {
      name: file.name,
      packFiles,
      uiCount,
      blockTextureCount: [...packTex.keys()].filter((key) => key.startsWith('block/')).length,
      flatIconCount,
      cubeIconCount,
      changed: [...changed].sort(),
    };
  } catch (error) {
    newBlobUrls.forEach((url) => URL.revokeObjectURL(url));
    throw error;
  }
}

export function clearTexturePack() {
  activeBlobUrls.forEach((url) => URL.revokeObjectURL(url));
  activeBlobUrls = [];
  clearAssetOverrides();
}
