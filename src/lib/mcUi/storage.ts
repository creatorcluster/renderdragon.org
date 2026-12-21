import { DEFAULT_MC_UI_CONFIGS } from './defaults';
import { MC_TEXT_FONTS } from './font';
import type { McTextFont, McUiConfigs, McUiKind } from './types';

export interface SavedMcUiState {
  version: 1;
  configs: McUiConfigs;
  scene: McUiKind;
  advancedMode: boolean;
  exportScale: number;
}

const DB_NAME = 'renderdragon-mc-ui';
const DB_STORE = 'state';
const DB_KEY = 'current';
const LOCAL_KEY = 'renderdragon.mcUi.state.v1';

const SCENE_KEYS: Exclude<keyof McUiConfigs, 'font'>[] = [
  'bossBar',
  'chat',
  'sign',
  'hotbar',
  'serverList',
  'deathScreen',
  'inventory',
  'customScreen',
];

export const MC_UI_KINDS: McUiKind[] = [
  'hotbar',
  'chat',
  'sign',
  'inventory',
  'serverList',
  'bossBar',
  'deathScreen',
  'customScreen',
];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local storage'));
  });
}

function idbGet(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not read local storage'));
  });
}

function idbPut(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not write local storage'));
    tx.onabort = () => reject(tx.error ?? new Error('Local storage write aborted'));
  });
}

export async function loadSavedMcUiState(): Promise<SavedMcUiState | null> {
  try {
    const db = await openDb();
    try {
      const stored = await idbGet(db, DB_KEY);
      if (stored && typeof stored === 'object') return stored as SavedMcUiState;
    } finally {
      db.close();
    }
  } catch {
    // Fall through to localStorage.
  }
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') return parsed as SavedMcUiState;
  } catch {
    // Ignore unreadable local state.
  }
  return null;
}

export async function saveMcUiState(state: SavedMcUiState): Promise<void> {
  try {
    const db = await openDb();
    try {
      await idbPut(db, DB_KEY, state);
      return;
    } finally {
      db.close();
    }
  } catch {
    // Fall through to localStorage.
  }
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or disabled; the editor keeps working in memory.
  }
}

/** Merge saved configs into current defaults so new fields and scenes keep working. */
export function mergeSavedMcUiConfigs(saved: unknown): McUiConfigs {
  const base = structuredClone(DEFAULT_MC_UI_CONFIGS);
  if (!saved || typeof saved !== 'object') return base;
  const source = saved as Record<string, unknown>;
  if (
    typeof source.font === 'string' &&
    MC_TEXT_FONTS.some((font) => font.id === source.font)
  ) {
    base.font = source.font as McTextFont;
  }
  const baseRecord = base as unknown as Record<string, Record<string, unknown>>;
  for (const key of SCENE_KEYS) {
    const value = source[key];
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    baseRecord[key] = { ...baseRecord[key], ...(value as Record<string, unknown>) };
  }
  // Repair required collections if a saved payload is missing or malformed.
  if (!Array.isArray(base.serverList.entries) || base.serverList.entries.length === 0) {
    base.serverList.entries = structuredClone(DEFAULT_MC_UI_CONFIGS.serverList.entries);
  }
  if (!Array.isArray(base.customScreen.buttons)) {
    base.customScreen.buttons = structuredClone(DEFAULT_MC_UI_CONFIGS.customScreen.buttons);
  }
  if (typeof base.customScreen.template !== 'string') {
    base.customScreen.template = DEFAULT_MC_UI_CONFIGS.customScreen.template;
  }
  return base;
}
