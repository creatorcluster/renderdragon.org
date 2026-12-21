// Loader/cache for the Minecraft UI textures extracted from the game jar.
import { useSyncExternalStore } from 'react';

const imageCache = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<HTMLImageElement>>();

/* ------------------------------------------------------------------ */
/* Runtime asset overrides (texture packs)                             */
/* ------------------------------------------------------------------ */

const assetOverrides = new Map<string, string>();
const listeners = new Set<() => void>();
let assetVersion = 0;
let cacheEpoch = 0;

export function resolveAssetSrc(src: string): string {
  return assetOverrides.get(src) ?? src;
}

export function getAssetVersion(): number {
  return assetVersion;
}

export function subscribeAssets(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function bumpAssetVersion() {
  assetVersion += 1;
  cacheEpoch += 1;
  imageCache.clear();
  pending.clear();
  listeners.forEach((listener) => listener());
}

/** Replaces the whole override table and drops every cached decoded image. */
export function setAssetOverrides(overrides: Map<string, string> | Record<string, string>) {
  assetOverrides.clear();
  const entries = overrides instanceof Map ? overrides.entries() : Object.entries(overrides);
  for (const [key, value] of entries) assetOverrides.set(key, value);
  bumpAssetVersion();
}

export function getAssetOverride(logicalKey: string): string | undefined {
  return assetOverrides.get(logicalKey);
}

export function clearAssetOverrides() {
  assetOverrides.clear();
  bumpAssetVersion();
}

export function useAssetVersion(): number {
  return useSyncExternalStore(subscribeAssets, getAssetVersion, getAssetVersion);
}

/* ------------------------------------------------------------------ */
/* Image loading                                                       */
/* ------------------------------------------------------------------ */

export function loadImage(src: string): Promise<HTMLImageElement> {
  const resolved = resolveAssetSrc(src);
  const cached = imageCache.get(resolved);
  if (cached && cached.complete && cached.naturalWidth > 0) return Promise.resolve(cached);
  const inFlight = pending.get(resolved);
  if (inFlight) return inFlight;

  const epoch = cacheEpoch;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (epoch === cacheEpoch) {
        imageCache.set(resolved, img);
        pending.delete(resolved);
      }
      resolve(img);
    };
    img.onerror = () => {
      if (epoch === cacheEpoch) pending.delete(resolved);
      reject(new Error(`Failed to load image: ${resolved}`));
    };
    img.src = resolved;
  });
  pending.set(resolved, promise);
  return promise;
}

export function getImage(src: string): HTMLImageElement | undefined {
  const resolved = resolveAssetSrc(src);
  const img = imageCache.get(resolved);
  if (img && img.complete && img.naturalWidth > 0) return img;
  return undefined;
}

/** Loads an arbitrary URL (bypassing the override table). */
export function loadRawImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
    img.src = url;
  });
}

export const MC_UI_BASE = '/mc-ui';

export const MC_FONT_PATH = `${MC_UI_BASE}/font/ascii.png`;

export const BOSS_BAR_COLORS = ['red', 'pink', 'blue', 'green', 'yellow', 'purple', 'white'] as const;
export const BOSS_BAR_STYLES = ['solid', 'notched_6', 'notched_10', 'notched_12', 'notched_20'] as const;
export const SIGN_WOODS = [
  'oak',
  'spruce',
  'birch',
  'jungle',
  'acacia',
  'dark_oak',
  'mangrove',
  'cherry',
  'pale_oak',
  'poplar',
  'bamboo',
  'crimson',
  'warped',
] as const;

export function bossBarTexture(color: string, part: 'background' | 'progress'): string {
  return `${MC_UI_BASE}/boss_bar/${color}_${part}.png`;
}

export function bossBarNotchTexture(style: string): string {
  return `${MC_UI_BASE}/boss_bar/${style}_background.png`;
}

export function signTexture(wood: string): string {
  return `${MC_UI_BASE}/signs/${wood}.png`;
}

export const DEFAULT_STEVE_SKIN = `${MC_UI_BASE}/skins/steve.png`;
export const DEFAULT_ALEX_SKIN = `${MC_UI_BASE}/skins/alex.png`;

/** Armor texture sets extracted from 26.3 (`textures/entity/equipment`). */
export const ARMOR_MATERIALS = [
  'leather',
  'chainmail',
  'copper',
  'diamond',
  'gold',
  'iron',
  'netherite',
  'turtle_scute',
] as const;
export type ArmorMaterial = (typeof ARMOR_MATERIALS)[number];

export const ARMOR_LEGGING_MATERIALS = ARMOR_MATERIALS.filter(
  (material) => material !== 'turtle_scute',
) as Exclude<ArmorMaterial, 'turtle_scute'>[];

export function armorTexture(material: string, leggings: boolean): string {
  return `${MC_UI_BASE}/armor/${leggings ? 'humanoid_leggings' : 'humanoid'}/${material}.png`;
}

export function armorOverlayTexture(leggings: boolean): string {
  return `${MC_UI_BASE}/armor/${leggings ? 'humanoid_leggings' : 'humanoid'}/leather_overlay.png`;
}

export const ARMOR_GLINT_TEXTURE = `${MC_UI_BASE}/misc/enchanted_glint_armor.png`;
export const SERVER_LIST_BACKGROUND = `${MC_UI_BASE}/server_list/background.png`;
export const CUSTOM_SCREEN_ICON = `${MC_UI_BASE}/items/painting.png`;

/** Every UI texture referenced by the canvas renderers. */
export const HUD_TEXTURE_FILES = [
  'air_empty.png',
  'air.png',
  'armor_empty.png',
  'armor_full.png',
  'armor_half.png',
  'crosshair.png',
  'experience_bar_background.png',
  'experience_bar_progress.png',
  'food_empty.png',
  'food_full.png',
  'food_half.png',
  'heart/container.png',
  'heart/container_hardcore.png',
  'heart/full.png',
  'heart/half.png',
  'heart/hardcore_full.png',
  'heart/hardcore_half.png',
  'hotbar.png',
  'hotbar_offhand_left.png',
  'hotbar_offhand_right.png',
  'hotbar_selection.png',
] as const;

export const WIDGET_TEXTURE_FILES = [
  'button.png',
  'button_disabled.png',
  'button_highlighted.png',
  'slot_frame.png',
  'text_field.png',
] as const;

export const PING_TEXTURE_FILES = [
  'ping_1.png',
  'ping_2.png',
  'ping_3.png',
  'ping_4.png',
  'ping_5.png',
  'unreachable.png',
] as const;

export const BASE_ASSETS: string[] = [
  MC_FONT_PATH,
  `${MC_UI_BASE}/font/accented.png`,
  `${MC_UI_BASE}/font/nonlatin_european.png`,
  // Hotbar + HUD
  ...HUD_TEXTURE_FILES.map((file) => `${MC_UI_BASE}/hud/${file}`),
  // Inventory + buttons
  `${MC_UI_BASE}/container/inventory.png`,
  ...WIDGET_TEXTURE_FILES.map((file) => `${MC_UI_BASE}/widget/${file}`),
  // Server list ping icons
  ...PING_TEXTURE_FILES.map((file) => `${MC_UI_BASE}/ping/${file}`),
  // Boss bars
  ...BOSS_BAR_COLORS.flatMap((color) => [
    bossBarTexture(color, 'background'),
    bossBarTexture(color, 'progress'),
  ]),
  ...BOSS_BAR_STYLES.filter((style) => style !== 'solid').map((style) => bossBarNotchTexture(style)),
  // Signs
  ...SIGN_WOODS.map((wood) => signTexture(wood)),
  // Worn armor + enchantment glint
  ...ARMOR_MATERIALS.map((material) => armorTexture(material, false)),
  armorOverlayTexture(false),
  ...ARMOR_LEGGING_MATERIALS.map((material) => armorTexture(material, true)),
  armorOverlayTexture(true),
  ARMOR_GLINT_TEXTURE,
  // Server list backdrop, default server icon, custom screen icon + player skins
  SERVER_LIST_BACKGROUND,
  `${MC_UI_BASE}/items/crafting_table.png`,
  CUSTOM_SCREEN_ICON,
  DEFAULT_STEVE_SKIN,
  DEFAULT_ALEX_SKIN,
];

export const DEFAULT_SERVER_ICON = `${MC_UI_BASE}/items/crafting_table.png`;

export function pingTexture(level: number): string {
  const rounded = Math.round(level);
  if (rounded < 1) return `${MC_UI_BASE}/ping/unreachable.png`;
  if (rounded > 5) return `${MC_UI_BASE}/ping/ping_5.png`;
  return `${MC_UI_BASE}/ping/ping_${rounded}.png`;
}

/** Item slots used by the hotbar/inventory tabs. `inv` = 27 main slots, `hotbar` = 9. */
export const INVENTORY_SLOT_IDS: string[] = [
  'armor0',
  'armor1',
  'armor2',
  'armor3',
  'offhand',
  'craft0',
  'craft1',
  'craft2',
  'craft3',
  'result',
  ...Array.from({ length: 27 }, (_, i) => `inv${i}`),
  ...Array.from({ length: 9 }, (_, i) => `hotbar${i}`),
];

/** Canvas pixel rectangle (16x16 item area) for every inventory slot. */
export const INVENTORY_SLOT_RECTS: Record<string, { x: number; y: number; label: string }> = {
  armor0: { x: 8, y: 8, label: 'Helmet' },
  armor1: { x: 8, y: 26, label: 'Chestplate' },
  armor2: { x: 8, y: 44, label: 'Leggings' },
  armor3: { x: 8, y: 62, label: 'Boots' },
  offhand: { x: 77, y: 62, label: 'Offhand' },
  craft0: { x: 98, y: 18, label: 'Crafting 1' },
  craft1: { x: 116, y: 18, label: 'Crafting 2' },
  craft2: { x: 98, y: 36, label: 'Crafting 3' },
  craft3: { x: 116, y: 36, label: 'Crafting 4' },
  result: { x: 154, y: 28, label: 'Crafting result' },
  ...Object.fromEntries(
    Array.from({ length: 27 }, (_, i) => [
      `inv${i}`,
      {
        x: 8 + (i % 9) * 18,
        y: 84 + Math.floor(i / 9) * 18,
        label: `Inventory slot ${i + 1}`,
      },
    ]),
  ),
  ...Object.fromEntries(
    Array.from({ length: 9 }, (_, i) => [
      `hotbar${i}`,
      { x: 8 + i * 18, y: 142, label: `Hotbar slot ${i + 1}` },
    ]),
  ),
};

export function defaultItemSlot(): McItemSlotDefault {
  return { item: null, count: 1 };
}

interface McItemSlotDefault {
  item: string | null;
  count: number;
}

export function collectImagePaths(configs: {
  hotbar?: { slots?: { item: string | null }[] };
  inventory?: { slots?: Record<string, { item: string | null }>; skinSrc?: string | null };
  serverList?: {
    entries?: { iconSrc?: string }[];
    backgroundSrc?: string | null;
  };
  deathScreen?: { showBackground?: boolean; backgroundSrc?: string | null };
  customScreen?: { iconSrc?: string | null; backgroundSrc?: string | null };
}): string[] {
  const paths = new Set<string>();
  configs.hotbar?.slots?.forEach((slot) => {
    if (slot.item) paths.add(slot.item);
  });
  if (configs.inventory?.slots) {
    Object.values(configs.inventory.slots).forEach((slot) => {
      if (slot.item) paths.add(slot.item);
    });
  }
  if (configs.inventory?.skinSrc) paths.add(configs.inventory.skinSrc);
  configs.serverList?.entries?.forEach((entry) => {
    if (entry.iconSrc) paths.add(entry.iconSrc);
  });
  if (configs.serverList?.backgroundSrc) paths.add(configs.serverList.backgroundSrc);
  if (configs.deathScreen?.backgroundSrc) paths.add(configs.deathScreen.backgroundSrc);
  if (configs.customScreen?.iconSrc) paths.add(configs.customScreen.iconSrc);
  if (configs.customScreen?.backgroundSrc) paths.add(configs.customScreen.backgroundSrc);
  return [...paths];
}

export function normalizeSlot(slot: Partial<McItemSlotDefault> | undefined): { item: string | null; count: number } {
  return { item: slot?.item ?? null, count: slot?.count ?? 1 };
}
