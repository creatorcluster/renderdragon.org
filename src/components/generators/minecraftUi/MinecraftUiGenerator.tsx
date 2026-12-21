import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  IconAdjustments,
  IconBackpack,
  IconChevronDown,
  IconCrown,
  IconDownload,
  IconHandStop,
  IconMessage,
  IconRefresh,
  IconRotate,
  IconScreen,
  IconSignLeft,
  IconSkull,
  IconSwords,
  IconUsers,
} from './PixelIcon';
import {
  BASE_ASSETS,
  CUSTOM_SCREEN_ICON,
  DEFAULT_SERVER_ICON,
  loadImage,
  loadRawImage,
  useAssetVersion,
} from '@/lib/mcUi/assets';
import { DEFAULT_MC_UI_CONFIGS } from '@/lib/mcUi/defaults';
import { ensureMcFontsLoaded } from '@/lib/mcUi/font';
import { PLAYER_BOX } from '@/lib/mcUi/playerRenderer';
import {
  drawMcUi,
  getCanvasSize,
  hotbarSlotAt,
  inventorySlotAt,
  type CanvasSize,
} from '@/lib/mcUi/renderers';
import {
  loadSavedMcUiState,
  MC_UI_KINDS,
  mergeSavedMcUiConfigs,
  saveMcUiState,
} from '@/lib/mcUi/storage';
import {
  applyTexturePack,
  clearTexturePack,
  type TexturePackSummary,
} from '@/lib/mcUi/texturePack';
import type { McTextFont, McUiConfigs, McUiKind, ServerListEntry } from '@/lib/mcUi/types';
import SceneControls, { type UploadTarget, type UpdateMcUiConfig } from './SceneControls';
import { useMcItems } from './ItemPicker';
import { TexturePackPanel } from './TexturePackPanel';
import CanvasWorkspace from './CanvasWorkspace';
import EditorTopBar, { type EditorSceneMeta } from './EditorTopBar';
import { chipClass, groupLabel } from './fields';
import { InfoTip } from './InfoTip';

interface SceneMeta extends EditorSceneMeta {
  zoom: number;
  hint: string;
}

const SCENES: SceneMeta[] = [
  {
    id: 'hotbar',
    label: 'Hotbar & HUD',
    icon: IconSwords,
    zoom: 3,
    hint: 'Hotbar items, armor bar, experience and stack counts from Minecraft 26.3.',
  },
  {
    id: 'chat',
    label: 'Chat',
    icon: IconMessage,
    zoom: 2.5,
    hint: 'Chat lines with the real game font and translucent message bars.',
  },
  {
    id: 'sign',
    label: 'Sign',
    icon: IconSignLeft,
    zoom: 4,
    hint: 'A transparent wooden sign with four lines of text.',
  },
  {
    id: 'inventory',
    label: 'Inventory',
    icon: IconBackpack,
    zoom: 3,
    hint: 'The survival inventory with a 3D player preview that looks at its anchor.',
  },
  {
    id: 'serverList',
    label: 'Server list',
    icon: IconUsers,
    zoom: 1.8,
    hint: 'Stacked server entries with icons, MOTDs, player counts, ping and a custom background.',
  },
  {
    id: 'bossBar',
    label: 'Boss bar',
    icon: IconCrown,
    zoom: 3,
    hint: 'A boss health bar with colors and notched styles.',
  },
  {
    id: 'deathScreen',
    label: 'Death screen',
    icon: IconSkull,
    zoom: 1.6,
    hint: 'Death title, score and buttons. Export it transparent or over your own screenshot.',
  },
  {
    id: 'customScreen',
    label: 'Custom screen',
    icon: IconScreen,
    zoom: 1.8,
    hint: 'Pick any Minecraft screen, edit its title, buttons, text, icon and background, then download it.',
  },
];

const EXPORT_SCALES = [1, 2, 3, 4];
const HISTORY_LIMIT = 80;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const CHECKER: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg,#1b1b23 25%,transparent 25%),linear-gradient(-45deg,#1b1b23 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#1b1b23 75%),linear-gradient(-45deg,transparent 75%,#1b1b23 75%)',
  backgroundSize: '22px 22px',
  backgroundPosition: '0 0,0 11px,11px -11px,-11px 0',
};

type InspectorTab = 'properties' | 'export' | 'pack';

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read that image.'));
    };
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(blob);
  });
}

function exportFilename(scene: McUiKind, size: CanvasSize, scale: number) {
  return `minecraft-${scene.replace(/([A-Z])/g, '-$1').toLowerCase()}-${size.width * scale}x${size.height * scale}.png`;
}

function ExportPanel({
  scene,
  sceneLabel,
  size,
  exportScale,
  onScaleChange,
  onExport,
}: {
  scene: McUiKind;
  sceneLabel: string;
  size: CanvasSize;
  exportScale: number;
  onScaleChange: (scale: number) => void;
  onExport: () => void;
}) {
  const outW = size.width * exportScale;
  const outH = size.height * exportScale;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="space-y-4 p-3">
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5">
              <h3 className="font-sans text-xs font-semibold tracking-normal">Export size</h3>
              <InfoTip label="About export size">
                Saves the {sceneLabel} scene at {exportScale}×. Empty pixels stay transparent.
              </InfoTip>
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">{exportScale}×</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {EXPORT_SCALES.map((scale) => (
              <button
                key={scale}
                type="button"
                aria-label={`${scale}x export scale`}
                onClick={() => onScaleChange(scale)}
                className={cn(
                  'flex h-12 flex-col items-center justify-center gap-0.5 border text-xs font-medium transition-colors lg:h-11',
                  exportScale === scale
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-background/50 text-muted-foreground hover:text-foreground',
                )}
              >
                {scale}×
                <span className="font-mono text-[9px] opacity-70">
                  {size.width * scale}×{size.height * scale}
                </span>
              </button>
            ))}
          </div>
          <div className="border border-border bg-background/50">
            <div className="flex items-center justify-between border-b border-border px-2.5 py-2 text-[11px]">
              <span className="text-muted-foreground">Output size</span>
              <span className="font-mono text-foreground">
                {outW} × {outH} px
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-border px-2.5 py-2 text-[11px]">
              <span className="text-muted-foreground">Canvas size</span>
              <span className="font-mono text-foreground">
                {size.width} × {size.height} px
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-border px-2.5 py-2 text-[11px]">
              <span className="text-muted-foreground">Format</span>
              <span className="text-foreground">PNG</span>
            </div>
            <div className="flex items-center justify-between px-2.5 py-2 text-[11px]">
              <span className="text-muted-foreground">Background</span>
              <span className="text-foreground">Transparent</span>
            </div>
          </div>
          <Button type="button" className="h-11 w-full lg:h-10" onClick={onExport}>
            <IconDownload className="mr-2 h-4 w-4" /> Download PNG
          </Button>
        </section>

        <section className="space-y-2 border-t border-border pt-3">
          <span className="inline-flex items-center gap-1.5">
            <h3 className="font-sans text-xs font-semibold tracking-normal">Filename</h3>
            <InfoTip label="About the filename">
              Ctrl S exports with these settings.
            </InfoTip>
          </span>
          <p className="break-all border border-border bg-background/50 px-2.5 py-2 font-mono text-[10px] leading-relaxed text-muted-foreground">
            {exportFilename(scene, size, exportScale)}
          </p>
        </section>
      </div>
    </div>
  );
}

const MinecraftUiGenerator = () => {
  const [scene, setScene] = useState<McUiKind>('inventory');
  const [configs, setConfigs] = useState<McUiConfigs>(() => structuredClone(DEFAULT_MC_UI_CONFIGS));
  const configsRef = useRef(configs);
  configsRef.current = configs;
  const historyRef = useRef<{ past: McUiConfigs[]; future: McUiConfigs[] }>({
    past: [],
    future: [],
  });
  const [historyTick, setHistoryTick] = useState(0);
  const [hotbarEditSlot, setHotbarEditSlot] = useState(0);
  const [inventoryEditSlot, setInventoryEditSlot] = useState('inv0');
  const [exportScale, setExportScale] = useState(2);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('properties');
  const [advancedMode, setAdvancedMode] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [showRulers, setShowRulers] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024,
  );
  const [showTransparencyGrid, setShowTransparencyGrid] = useState(true);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(true);
  const [assetTick, setAssetTick] = useState(0);
  const [draggingAnchor, setDraggingAnchor] = useState(false);
  const [packSummary, setPackSummary] = useState<TexturePackSummary | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const [packBusy, setPackBusy] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const sceneStripRef = useRef<HTMLDivElement>(null);
  const activeSceneButtonRef = useRef<HTMLButtonElement>(null);
  const assetVersion = useAssetVersion();
  const { items, error: itemsError } = useMcItems();

  const activeScene = SCENES.find((entry) => entry.id === scene) ?? SCENES[0];
  const previewResolution = clamp(Math.round(activeScene.zoom), 1, 4);
  const size = useMemo(() => {
    void assetTick; // Re-measure after images or web fonts finish loading.
    return getCanvasSize(scene, configs);
  }, [scene, configs, assetTick]);
  const sceneSizes = useMemo(() => {
    void assetTick;
    return Object.fromEntries(
      SCENES.map((entry) => [entry.id, getCanvasSize(entry.id, configs)]),
    ) as Record<McUiKind, CanvasSize>;
  }, [configs, assetTick]);

  const update = useCallback<UpdateMcUiConfig>((kind, patch) => {
    const prev = configsRef.current;
    const current = prev[kind] as unknown as Record<string, unknown>;
    const changed = Object.entries(patch).some(([key, value]) => !Object.is(current[key], value));
    if (!changed) return;
    const next = { ...prev, [kind]: { ...prev[kind], ...patch } } as McUiConfigs;
    const history = historyRef.current;
    history.past.push(prev);
    if (history.past.length > HISTORY_LIMIT) history.past.shift();
    history.future = [];
    configsRef.current = next;
    setConfigs(next);
    setHistoryTick((value) => value + 1);
  }, []);

  const updateFont = useCallback((font: McTextFont) => {
    const prev = configsRef.current;
    if (prev.font === font) return;
    const next = { ...prev, font };
    const history = historyRef.current;
    history.past.push(prev);
    if (history.past.length > HISTORY_LIMIT) history.past.shift();
    history.future = [];
    configsRef.current = next;
    setConfigs(next);
    setHistoryTick((value) => value + 1);
  }, []);

  const toggleAdvanced = useCallback(() => {
    setAdvancedMode((value) => {
      const next = !value;
      if (next) {
        setInspectorTab('properties');
        setMobilePanelOpen(true);
      }
      return next;
    });
  }, []);

  const undo = useCallback(() => {
    const history = historyRef.current;
    const prev = history.past.pop();
    if (!prev) return;
    history.future.push(configsRef.current);
    configsRef.current = prev;
    setConfigs(prev);
    setHistoryTick((value) => value + 1);
  }, []);

  const redo = useCallback(() => {
    const history = historyRef.current;
    const next = history.future.pop();
    if (!next) return;
    history.past.push(configsRef.current);
    configsRef.current = next;
    setConfigs(next);
    setHistoryTick((value) => value + 1);
  }, []);

  const pushDocumentChange = useCallback((next: McUiConfigs) => {
    const prev = configsRef.current;
    const history = historyRef.current;
    history.past.push(prev);
    if (history.past.length > HISTORY_LIMIT) history.past.shift();
    history.future = [];
    configsRef.current = next;
    setConfigs(next);
    setHistoryTick((value) => value + 1);
  }, []);

  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;
  void historyTick;

  const requiredImages = useMemo(() => {
    const set = new Set<string>(BASE_ASSETS);
    configs.hotbar.slots.forEach((slot) => {
      if (slot.item) set.add(slot.item);
    });
    Object.values(configs.inventory.slots).forEach((slot) => {
      if (slot.item) set.add(slot.item);
    });
    if (configs.hotbar.armorIconSrc) set.add(configs.hotbar.armorIconSrc);
    if (configs.inventory.skinSrc) set.add(configs.inventory.skinSrc);
    configs.serverList.entries.forEach((entry) => {
      if (entry.iconSrc) set.add(entry.iconSrc);
    });
    if (configs.serverList.backgroundSrc) set.add(configs.serverList.backgroundSrc);
    if (configs.deathScreen.backgroundSrc) set.add(configs.deathScreen.backgroundSrc);
    if (configs.customScreen.iconSrc) set.add(configs.customScreen.iconSrc);
    if (configs.customScreen.backgroundSrc) set.add(configs.customScreen.backgroundSrc);
    return [...set].sort();
  }, [
    configs.hotbar.slots,
    configs.hotbar.armorIconSrc,
    configs.inventory.slots,
    configs.inventory.skinSrc,
    configs.serverList.entries,
    configs.serverList.backgroundSrc,
    configs.deathScreen.backgroundSrc,
    configs.customScreen.iconSrc,
    configs.customScreen.backgroundSrc,
  ]);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled(requiredImages.map((src) => loadImage(src))).then(() => {
      if (!cancelled) setAssetTick((tick) => tick + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [requiredImages, assetVersion]);

  useEffect(() => {
    let cancelled = false;
    ensureMcFontsLoaded().then(() => {
      if (!cancelled) setAssetTick((tick) => tick + 1);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /* Restore the last local auto-save once when the generator opens. */
  useEffect(() => {
    let cancelled = false;
    loadSavedMcUiState()
      .then((saved) => {
        if (cancelled || !saved) return;
        const merged = mergeSavedMcUiConfigs(saved.configs);
        configsRef.current = merged;
        historyRef.current = { past: [], future: [] };
        setConfigs(merged);
        setHistoryTick((value) => value + 1);
        if (MC_UI_KINDS.includes(saved.scene)) setScene(saved.scene);
        if (typeof saved.advancedMode === 'boolean') setAdvancedMode(saved.advancedMode);
        if (EXPORT_SCALES.includes(saved.exportScale)) setExportScale(saved.exportScale);
      })
      .catch(() => {
        // Keep defaults when local saves cannot be read.
      })
      .finally(() => {
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* Auto-save every scene category and editor state locally. */
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void saveMcUiState({
        version: 1,
        configs,
        scene,
        advancedMode,
        exportScale,
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [hydrated, configs, scene, advancedMode, exportScale]);

  /* Draw the simple interface preview canvas. */
  useEffect(() => {
    if (advancedMode) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const targetW = size.width * previewResolution;
    const targetH = size.height * previewResolution;
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawMcUi(scene, ctx, configs, previewResolution);
  }, [
    advancedMode,
    scene,
    configs,
    size.width,
    size.height,
    assetTick,
    assetVersion,
    previewResolution,
  ]);

  /* The texture pack tab only exists in the mobile inspector. */
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => {
      if (query.matches) setInspectorTab((tab) => (tab === 'pack' ? 'properties' : tab));
    };
    handleChange();
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  const selectScene = useCallback((kind: McUiKind) => {
    setScene(kind);
    setInspectorTab('properties');
  }, []);

  /* Keep the active scene visible in the horizontal scene strip on small screens. */
  useEffect(() => {
    const strip = sceneStripRef.current;
    const button = activeSceneButtonRef.current;
    if (!strip || !button) return;
    if (strip.scrollWidth <= strip.clientWidth + 1) return;
    const stripRect = strip.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const delta = buttonRect.left - stripRect.left;
    const target = strip.scrollLeft + delta - (strip.clientWidth - buttonRect.width) / 2;
    strip.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [scene]);

  const handleSelectHotbarSlot = useCallback((slot: number) => {
    setHotbarEditSlot(slot);
    setInspectorTab('properties');
    setMobilePanelOpen(true);
  }, []);

  const handleSelectInventorySlot = useCallback((slot: string) => {
    setInventoryEditSlot(slot);
    setInspectorTab('properties');
    setMobilePanelOpen(true);
  }, []);

  const handleAnchorChange = useCallback(
    (anchorX: number, anchorY: number) => update('inventory', { anchorX, anchorY }),
    [update],
  );

  const logicalPoint = (clientX: number, clientY: number) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * size.width,
      y: ((clientY - rect.top) / rect.height) * size.height,
    };
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (scene !== 'hotbar' && scene !== 'inventory') return;
    const point = logicalPoint(event.clientX, event.clientY);
    if (!point) return;
    if (scene === 'hotbar') {
      const slot = hotbarSlotAt(configs.hotbar, point.x, point.y);
      if (slot !== null) {
        setHotbarEditSlot(slot);
        setInspectorTab('properties');
      }
    } else {
      const slot = inventorySlotAt(point.x, point.y);
      if (slot) {
        setInventoryEditSlot(slot);
        setInspectorTab('properties');
      }
    }
  };

  const updateAnchorFromPointer = (clientX: number, clientY: number) => {
    const point = logicalPoint(clientX, clientY);
    if (!point) return;
    const anchorX = Math.round(clamp(point.x, PLAYER_BOX.x, PLAYER_BOX.x + PLAYER_BOX.width) * 2) / 2;
    const anchorY = Math.round(clamp(point.y, PLAYER_BOX.y, PLAYER_BOX.y + PLAYER_BOX.height) * 2) / 2;
    update('inventory', { anchorX, anchorY });
  };

  const handleUpload = async (target: UploadTarget, file: File, entryId?: string) => {
    if (!file.type.startsWith('image/')) {
      toast.error('That file is not an image.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('That image is over 8 MB.');
      return;
    }
    let url: string;
    try {
      url = await readAsDataUrl(file);
    } catch {
      toast.error('Could not read that image.');
      return;
    }
    if (target === 'inventoryPlayer') {
      try {
        const img = await loadRawImage(url);
        const valid = img.naturalWidth === 64 && (img.naturalHeight === 64 || img.naturalHeight === 32);
        if (!valid) {
          toast.error('Use a 64×64 skin PNG, or a legacy 64×32 one.');
          return;
        }
      } catch {
        toast.error('Could not read that skin image.');
        return;
      }
      update('inventory', { skinSrc: url });
    } else if (target === 'serverIcon') {
      const current = configsRef.current.serverList.entries;
      const targetId = entryId ?? current[0]?.id;
      if (!targetId) return;
      update('serverList', {
        entries: current.map((entry) =>
          entry.id === targetId ? { ...entry, iconSrc: url } : entry,
        ),
      });
    } else if (target === 'serverBackground') {
      update('serverList', { backgroundSrc: url, showBackground: true });
    } else if (target === 'hotbarArmorIcon') {
      update('hotbar', { armorIconSrc: url });
    } else if (target === 'customScreenIcon') {
      update('customScreen', { iconSrc: url, showIcon: true });
    } else if (target === 'customScreenBackground') {
      update('customScreen', { backgroundSrc: url, showBackground: true });
    } else {
      update('deathScreen', { backgroundSrc: url, showBackground: true });
    }
  };

  const handleClear = (target: UploadTarget, entryId?: string) => {
    if (target === 'serverIcon') {
      const current = configsRef.current.serverList.entries;
      const targetId = entryId ?? current[0]?.id;
      if (!targetId) return;
      update('serverList', {
        entries: current.map((entry) =>
          entry.id === targetId ? { ...entry, iconSrc: DEFAULT_SERVER_ICON } : entry,
        ),
      });
    } else if (target === 'serverBackground') {
      update('serverList', { backgroundSrc: null });
    } else if (target === 'deathBackground') {
      update('deathScreen', { backgroundSrc: null });
    } else if (target === 'hotbarArmorIcon') {
      update('hotbar', { armorIconSrc: null });
    } else if (target === 'customScreenIcon') {
      update('customScreen', { iconSrc: CUSTOM_SCREEN_ICON });
    } else if (target === 'customScreenBackground') {
      update('customScreen', { backgroundSrc: null });
    } else {
      update('inventory', { skinSrc: null });
    }
  };

  const handleFetchSkin = async (username: string) => {
    const name = username.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
      throw new Error('Enter a Minecraft username. Use 3 to 16 letters, numbers or underscores.');
    }

    let blob: Blob | null = null;
    for (const source of [
      `https://mc-heads.net/skin/${encodeURIComponent(name)}`,
      `https://minotar.net/skin/${encodeURIComponent(name)}`,
    ]) {
      try {
        const response = await fetch(source);
        if (!response.ok) continue;
        const type = response.headers.get('content-type') ?? '';
        if (!type.startsWith('image/')) continue;
        const candidate = await response.blob();
        if (candidate.type.startsWith('image/') && candidate.size <= 8 * 1024 * 1024) {
          blob = candidate;
          break;
        }
      } catch {
        // Try the next skin source.
      }
    }
    if (!blob) {
      throw new Error(`No skin found for ${name}. Check the username and try again.`);
    }

    const dataUrl = await readAsDataUrl(blob);
    try {
      const img = await loadRawImage(dataUrl);
      const valid = img.naturalWidth === 64 && (img.naturalHeight === 64 || img.naturalHeight === 32);
      if (!valid) {
        throw new Error('That player\'s skin is not a standard 64×64 PNG.');
      }
    } catch (error) {
      throw error instanceof Error ? error : new Error('Could not read that skin image.');
    }
    update('inventory', { skinSrc: dataUrl });
    toast.success(`Loaded the skin for ${name}.`);
  };

  const handleServerFetch = async (address: string, entryId?: string) => {
    const query = address.trim();
    if (!query) throw new Error('Enter a Minecraft server address.');

    let response: Response;
    try {
      response = await fetch(`/api/server-status?address=${encodeURIComponent(query)}`);
    } catch {
      throw new Error('Could not reach the server lookup. Check your connection and try again.');
    }

    let payload: Record<string, unknown> | null = null;
    try {
      payload = (await response.json()) as Record<string, unknown>;
    } catch {
      payload = null;
    }
    if (!response.ok) {
      throw new Error(
        (typeof payload?.error === 'string' && payload.error) ||
          `Server lookup failed (HTTP ${response.status}).`,
      );
    }
    if (!payload || payload.online !== true) {
      const label = typeof payload?.address === 'string' ? payload.address : query;
      throw new Error(`${label} is offline or did not respond.`);
    }

    let icon =
      typeof payload.icon === 'string' && payload.icon.startsWith('data:image/')
        ? payload.icon
        : DEFAULT_SERVER_ICON;
    if (icon !== DEFAULT_SERVER_ICON) {
      try {
        await loadImage(icon);
      } catch {
        icon = DEFAULT_SERVER_ICON;
      }
    }

    const motd = Array.isArray(payload.motd) ? payload.motd : [];
    const players = (payload.players ?? {}) as Record<string, unknown>;
    const label =
      (typeof payload.address === 'string' && payload.address) ||
      (typeof payload.host === 'string' && payload.host) ||
      query;

    const currentEntries = configsRef.current.serverList.entries;
    const targetId = entryId ?? currentEntries[0]?.id;
    if (!targetId) return;
    const patch: Partial<ServerListEntry> = {
      name: label,
      motd1: typeof motd[0] === 'string' ? motd[0] : '',
      motd2: typeof motd[1] === 'string' ? motd[1] : '',
      iconSrc: icon,
      players: String(Math.max(0, Math.trunc(Number(players.online ?? 0)) || 0)),
      maxPlayers: String(Math.max(0, Math.trunc(Number(players.max ?? 0)) || 0)),
      version: typeof payload.version === 'string' ? payload.version.slice(0, 24) : '',
      ping: Math.min(5, Math.max(1, Math.round(Number(payload.pingBars ?? 5)) || 5)),
    };
    update('serverList', {
      entries: currentEntries.map((entry) =>
        entry.id === targetId ? { ...entry, ...patch } : entry,
      ),
    });
    toast.success(`Loaded status for ${label}.`);
  };

  const handleApplyPack = async (file: File) => {
    setPackBusy(true);
    setPackError(null);
    try {
      const summary = await applyTexturePack(file);
      setPackSummary(summary);
      const icons = summary.flatIconCount + summary.cubeIconCount;
      toast.success(
        `Applied ${summary.name}. Updated ${summary.uiCount} UI texture${summary.uiCount === 1 ? '' : 's'} and ${icons} item icon${icons === 1 ? '' : 's'}.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not apply that texture pack.';
      setPackError(message);
      toast.error(message);
    } finally {
      setPackBusy(false);
    }
  };

  const handleClearPack = () => {
    clearTexturePack();
    setPackSummary(null);
    setPackError(null);
    toast.success('Texture pack removed. Using default 26.3 textures.');
  };

  const resetAll = () => {
    clearTexturePack();
    setPackSummary(null);
    setPackError(null);
    const defaults = structuredClone(DEFAULT_MC_UI_CONFIGS);
    configsRef.current = defaults;
    historyRef.current = { past: [], future: [] };
    setConfigs(defaults);
    setHistoryTick((value) => value + 1);
    setHotbarEditSlot(0);
    setInventoryEditSlot('inv0');
    setExportScale(2);
    toast.success('Reset everything to Minecraft defaults.');
  };

  const resetScene = () => {
    const current = configsRef.current;
    const next = {
      ...current,
      [scene]: structuredClone(DEFAULT_MC_UI_CONFIGS[scene]),
    } as McUiConfigs;
    pushDocumentChange(next);
    if (scene === 'hotbar') setHotbarEditSlot(0);
    if (scene === 'inventory') setInventoryEditSlot('inv0');
    toast.success(`Reset ${activeScene.label} to defaults.`);
  };

  const exportPng = useCallback(() => {
    const currentConfigs = configsRef.current;
    const currentSize = getCanvasSize(scene, currentConfigs);
    const out = document.createElement('canvas');
    out.width = currentSize.width * exportScale;
    out.height = currentSize.height * exportScale;
    const ctx = out.getContext('2d');
    if (!ctx) {
      toast.error('Your browser could not create a canvas for export.');
      return;
    }
    drawMcUi(scene, ctx, currentConfigs, exportScale);
    out.toBlob((blob) => {
      if (!blob) {
        toast.error('Could not export the PNG.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = exportFilename(scene, currentSize, exportScale);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${out.width}×${out.height} PNG.`);
    }, 'image/png');
  }, [scene, exportScale]);

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'z') {
        if (isTypingTarget(event.target)) return;
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (key === 'y') {
        if (isTypingTarget(event.target)) return;
        event.preventDefault();
        redo();
      } else if (key === 's') {
        event.preventDefault();
        exportPng();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, exportPng]);

  const ActiveIcon = activeScene.icon;

  const statusHint =
    scene === 'inventory'
      ? 'Select a slot to edit it. Drag the anchor to aim the player.'
      : scene === 'hotbar'
        ? 'Select a hotbar slot to edit it.'
        : null;

  if (!advancedMode) {
    const anchorPercentX = (configs.inventory.anchorX / size.width) * 100;
    const anchorPercentY = (configs.inventory.anchorY / size.height) * 100;

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {SCENES.map((entry) => {
              const Icon = entry.icon;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setScene(entry.id)}
                  className={cn(
                    'flex items-center gap-2 chamfer border px-3 py-2 text-sm font-medium transition-colors',
                    scene === entry.id
                      ? 'border-primary bg-primary/15 text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {entry.label}
                </button>
              );
            })}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9"
              onClick={resetAll}
            >
              <IconRefresh className="mr-1.5 h-4 w-4" /> Reset
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9"
              aria-label="Advanced mode"
              aria-pressed={false}
              onClick={toggleAdvanced}
            >
              <IconAdjustments className="mr-1.5 h-4 w-4" /> Advanced mode
            </Button>
          </div>
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(360px,430px)]">
          {/* Left: live preview + export */}
          <div className="order-1 min-w-0 space-y-4">
            <div
              className="chamfer flex min-h-[320px] items-center justify-center overflow-auto border border-border p-4 sm:p-6"
              style={CHECKER}
            >
              <div
                className="relative max-w-full"
                style={{ width: Math.min(size.width * activeScene.zoom, 960) }}
              >
                <canvas
                  ref={previewCanvasRef}
                  onClick={handleCanvasClick}
                  className={cn(
                    'block h-auto w-full [image-rendering:pixelated]',
                    (scene === 'hotbar' || scene === 'inventory') && 'cursor-pointer',
                  )}
                />
                {scene === 'inventory' && (
                  <button
                    type="button"
                    aria-label="Player look anchor, drag to move"
                    title="Player look anchor, drag to move"
                    onPointerDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      setDraggingAnchor(true);
                    }}
                    onPointerMove={(event) => {
                      if (!draggingAnchor) return;
                      event.stopPropagation();
                      updateAnchorFromPointer(event.clientX, event.clientY);
                    }}
                    onPointerUp={(event) => {
                      event.stopPropagation();
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                      }
                      setDraggingAnchor(false);
                    }}
                    onPointerCancel={(event) => {
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        event.currentTarget.releasePointerCapture(event.pointerId);
                      }
                      setDraggingAnchor(false);
                    }}
                    className={cn(
                      'absolute z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center border bg-background/70 transition-colors',
                      draggingAnchor
                        ? 'cursor-grabbing border-primary bg-primary/30'
                        : 'cursor-grab border-primary/80 hover:bg-primary/25',
                    )}
                    style={{ left: `${anchorPercentX}%`, top: `${anchorPercentY}%` }}
                  >
                    <span className="pointer-events-none block h-1.5 w-1.5 bg-primary" />
                    <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-primary/50" />
                    <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-primary/50" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border border-border bg-card p-3">
              <span className={groupLabel}>Export size</span>
              <div className="flex flex-wrap gap-1.5">
                {EXPORT_SCALES.map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    className={chipClass(exportScale === scale)}
                    onClick={() => setExportScale(scale)}
                  >
                    {scale}x
                  </button>
                ))}
              </div>
              <span className="font-mono text-xs text-muted-foreground">
                {size.width}×{size.height} native to {size.width * exportScale}×
                {size.height * exportScale}px
              </span>
              <Button type="button" onClick={exportPng} className="ml-auto">
                <IconDownload className="mr-2 h-4 w-4" /> Download PNG
              </Button>
            </div>
          </div>

          {/* Right: scrollable controls panel */}
          <div className="order-2 flex h-[72vh] min-h-[460px] flex-col border border-border bg-card lg:sticky lg:top-20 lg:h-[calc(100vh-6.5rem)] lg:max-h-[840px]">
            <div className="shrink-0 border-b border-border bg-card/95 p-4">
              <div className="flex items-center gap-1.5">
                <h3 className="text-lg font-semibold">{activeScene.label}</h3>
                <InfoTip label={`About ${activeScene.label}`}>{activeScene.hint}</InfoTip>
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              <TexturePackPanel
                summary={packSummary}
                error={packError}
                busy={packBusy}
                onApply={handleApplyPack}
                onClear={handleClearPack}
              />
              <div className="border-t border-border pt-4">
                <SceneControls
                  scene={scene}
                  configs={configs}
                  update={update}
                  hotbarEditSlot={hotbarEditSlot}
                  setHotbarEditSlot={setHotbarEditSlot}
                  inventoryEditSlot={inventoryEditSlot}
                  setInventoryEditSlot={setInventoryEditSlot}
                  items={items}
                  itemsError={itemsError}
                  advancedMode={false}
                  onFontChange={updateFont}
                  onUpload={handleUpload}
                  onClear={handleClear}
                  onFetchSkin={handleFetchSkin}
                  onFetchServer={handleServerFetch}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="chamfer flex h-[calc(100dvh-8rem)] min-h-[560px] max-h-[920px] flex-col overflow-hidden border border-border bg-background shadow-[0_18px_50px_rgba(0,0,0,0.35)] lg:h-[calc(100vh-11.5rem)] lg:min-h-[620px] lg:max-h-[1120px]">
      <EditorTopBar
        scenes={SCENES}
        activeScene={activeScene}
        activeSize={size}
        canUndo={canUndo}
        canRedo={canRedo}
        exportScale={exportScale}
        showRulers={showRulers}
        showTransparencyGrid={showTransparencyGrid}
        advancedMode={advancedMode}
        onUndo={undo}
        onRedo={redo}
        onResetAll={resetAll}
        onResetScene={resetScene}
        onExport={exportPng}
        onSceneChange={selectScene}
        onToggleRulers={() => setShowRulers((value) => !value)}
        onToggleTransparencyGrid={() => setShowTransparencyGrid((value) => !value)}
        onToggleAdvanced={toggleAdvanced}
      />

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[236px_minmax(0,1fr)_352px]">
        {/* Left dock: scenes + texture pack */}
        <aside className="flex min-h-0 shrink-0 flex-col border-b border-border bg-card/95 lg:border-b-0 lg:border-r">
          <div className="hidden h-9 shrink-0 items-center justify-between border-b border-border px-3 lg:flex">
            <span className="text-xs font-semibold">Scenes</span>
            <span className="font-mono text-[10px] text-muted-foreground">{SCENES.length}</span>
          </div>
          <div
            ref={sceneStripRef}
            className="scrollbar-hide flex gap-1.5 overflow-x-auto p-1.5 lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-0.5 lg:overflow-y-auto lg:p-1.5"
          >
            {SCENES.map((entry) => {
              const Icon = entry.icon;
              const entrySize = sceneSizes[entry.id];
              const active = scene === entry.id;
              return (
                <button
                  key={entry.id}
                  ref={active ? activeSceneButtonRef : undefined}
                  type="button"
                  onClick={() => selectScene(entry.id)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex w-auto shrink-0 items-center gap-2 border-l-2 px-2.5 py-1.5 text-left transition-colors lg:w-full lg:gap-2.5 lg:px-2 lg:py-2',
                    active
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-transparent bg-background/40 text-muted-foreground hover:bg-accent/60 hover:text-foreground lg:bg-transparent',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center border lg:h-7 lg:w-7',
                      active
                        ? 'border-primary/40 bg-primary/15 text-primary'
                        : 'border-border bg-background/60',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 lg:h-4 lg:w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block whitespace-nowrap text-[13px] font-medium lg:truncate">
                      {entry.label}
                    </span>
                    <span className="hidden font-mono text-[10px] text-muted-foreground lg:block">
                      {entrySize.width}×{entrySize.height} px
                    </span>
                  </span>
                  {active && <span className="hidden h-1.5 w-1.5 shrink-0 bg-primary lg:block" />}
                </button>
              );
            })}
          </div>
          <div className="hidden shrink-0 border-t border-border lg:block">
            <TexturePackPanel
              summary={packSummary}
              error={packError}
              busy={packBusy}
              onApply={handleApplyPack}
              onClear={handleClearPack}
            />
          </div>
        </aside>

        {/* Center workspace */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col lg:h-auto">
          <CanvasWorkspace
            scene={scene}
            sceneLabel={activeScene.label}
            configs={configs}
            size={size}
            assetTick={assetTick}
            assetVersion={assetVersion}
            showRulers={showRulers}
            showTransparencyGrid={showTransparencyGrid}
            hotbarEditSlot={hotbarEditSlot}
            inventoryEditSlot={inventoryEditSlot}
            onSelectHotbarSlot={handleSelectHotbarSlot}
            onSelectInventorySlot={handleSelectInventorySlot}
            onAnchorChange={handleAnchorChange}
            onToggleRulers={() => setShowRulers((value) => !value)}
            onToggleTransparencyGrid={() => setShowTransparencyGrid((value) => !value)}
          />
        </section>

        {/* Right dock: inspector */}
        <aside
          className={cn(
            'flex min-h-0 shrink-0 flex-col overflow-hidden border-t border-border bg-card/95 lg:h-auto lg:shrink lg:border-l lg:border-t-0',
            mobilePanelOpen ? 'h-[42%]' : 'h-11',
          )}
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-border pr-1 lg:h-9 lg:pr-1.5">
            <div
              className="flex h-full items-center"
              role="tablist"
              aria-label="Inspector panels"
            >
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'properties'}
                onClick={() => {
                  setInspectorTab('properties');
                  setMobilePanelOpen(true);
                }}
                className={cn(
                  'flex h-full items-center border-b-2 px-3.5 text-xs font-medium transition-colors lg:px-3',
                  inspectorTab === 'properties'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                Properties
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'export'}
                onClick={() => {
                  setInspectorTab('export');
                  setMobilePanelOpen(true);
                }}
                className={cn(
                  'flex h-full items-center border-b-2 px-3.5 text-xs font-medium transition-colors lg:px-3',
                  inspectorTab === 'export'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                Export
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'pack'}
                onClick={() => {
                  setInspectorTab('pack');
                  setMobilePanelOpen(true);
                }}
                className={cn(
                  'flex h-full items-center border-b-2 px-3.5 text-xs font-medium transition-colors lg:hidden',
                  inspectorTab === 'pack'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                Pack
              </button>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                title="Reset scene"
                aria-label="Reset scene"
                onClick={resetScene}
                className="flex h-9 w-9 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:h-7 lg:w-7"
              >
                <IconRotate className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={mobilePanelOpen ? 'Collapse inspector' : 'Expand inspector'}
                aria-expanded={mobilePanelOpen}
                onClick={() => setMobilePanelOpen((value) => !value)}
                className="flex h-9 w-9 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:hidden"
              >
                <IconChevronDown
                  className={cn('h-4 w-4 transition-transform', !mobilePanelOpen && 'rotate-180')}
                />
              </button>
            </div>
          </div>

          <div
            className={cn(
              'min-h-0 flex-1 flex-col lg:flex',
              mobilePanelOpen ? 'flex' : 'hidden',
            )}
          >
            {inspectorTab === 'properties' ? (
              <>
                <div className="shrink-0 border-b border-border px-3 py-2 lg:py-2.5">
                  <div className="flex items-center gap-2">
                    <ActiveIcon className="h-4 w-4 shrink-0 text-primary" />
                    <h2 className="font-sans text-sm font-semibold tracking-normal">
                      {activeScene.label}
                    </h2>
                    <InfoTip label={`About ${activeScene.label}`}>{activeScene.hint}</InfoTip>
                    <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                      {size.width} × {size.height} px
                    </span>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                  <SceneControls
                    scene={scene}
                    configs={configs}
                    update={update}
                    hotbarEditSlot={hotbarEditSlot}
                    setHotbarEditSlot={setHotbarEditSlot}
                    inventoryEditSlot={inventoryEditSlot}
                    setInventoryEditSlot={setInventoryEditSlot}
                    items={items}
                    itemsError={itemsError}
                    advancedMode={advancedMode}
                    onFontChange={updateFont}
                    onUpload={handleUpload}
                    onClear={handleClear}
                    onFetchSkin={handleFetchSkin}
                    onFetchServer={handleServerFetch}
                  />
                </div>
              </>
            ) : inspectorTab === 'export' ? (
              <ExportPanel
                scene={scene}
                sceneLabel={activeScene.label}
                size={size}
                exportScale={exportScale}
                onScaleChange={setExportScale}
                onExport={exportPng}
              />
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <TexturePackPanel
                  summary={packSummary}
                  error={packError}
                  busy={packBusy}
                  onApply={handleApplyPack}
                  onClear={handleClearPack}
                />
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Status bar */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-border bg-card/95 pl-2.5 pr-2.5 text-[10px] text-muted-foreground lg:h-7 lg:pl-28 min-[1900px]:pl-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
          <span className="truncate lg:hidden">Pinch to zoom, drag to pan</span>
          <span className="hidden shrink-0 items-center gap-1 lg:flex">
            <IconHandStop className="h-3 w-3" />
            Space + drag to pan
          </span>
          <span className="hidden shrink-0 lg:inline">Ctrl + scroll to zoom</span>
          {statusHint && (
            <span className="hidden min-w-0 truncate border-l border-border pl-2 lg:inline">
              {statusHint}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2 font-mono">
          <span>
            {size.width} × {size.height} px
          </span>
          <span className="hidden h-3 w-px bg-border sm:block" />
          <span className="hidden sm:inline">PNG, transparent</span>
          <span className="hidden h-3 w-px bg-border sm:block" />
          <span>Export {exportScale}×</span>
        </div>
      </div>
    </div>
  );
};

export default MinecraftUiGenerator;
