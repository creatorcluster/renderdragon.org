import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  IconBackpack,
  IconCrown,
  IconDownload,
  IconMessage,
  IconRefresh,
  IconSignLeft,
  IconSkull,
  IconSwords,
  IconUsers,
} from '@tabler/icons-react';
import {
  BASE_ASSETS,
  DEFAULT_SERVER_ICON,
  loadImage,
  loadRawImage,
  useAssetVersion,
} from '@/lib/mcUi/assets';
import { DEFAULT_MC_UI_CONFIGS } from '@/lib/mcUi/defaults';
import { PLAYER_BOX } from '@/lib/mcUi/playerRenderer';
import {
  drawMcUi,
  getCanvasSize,
  hotbarSlotAt,
  inventorySlotAt,
} from '@/lib/mcUi/renderers';
import {
  applyTexturePack,
  clearTexturePack,
  type TexturePackSummary,
} from '@/lib/mcUi/texturePack';
import type { McUiConfigs, McUiKind } from '@/lib/mcUi/types';
import SceneControls, { type UploadTarget, type UpdateMcUiConfig } from './SceneControls';
import { useMcItems } from './ItemPicker';
import { TexturePackPanel } from './TexturePackPanel';
import { chipClass, groupLabel } from './fields';

interface SceneMeta {
  id: McUiKind;
  label: string;
  icon: ComponentType<{ className?: string }>;
  zoom: number;
  hint: string;
}

const SCENES: SceneMeta[] = [
  {
    id: 'hotbar',
    label: 'Hotbar & HUD',
    icon: IconSwords,
    zoom: 3,
    hint: 'Hotbar items, hearts, hunger, armor and experience — extracted from Minecraft 26.3.',
  },
  {
    id: 'chat',
    label: 'Chat',
    icon: IconMessage,
    zoom: 2.5,
    hint: 'In-game chat lines with the real bitmap font and translucent message bars.',
  },
  {
    id: 'sign',
    label: 'Sign',
    icon: IconSignLeft,
    zoom: 4,
    hint: 'Transparent wooden sign with four customizable lines of text.',
  },
  {
    id: 'inventory',
    label: 'Inventory',
    icon: IconBackpack,
    zoom: 3,
    hint: 'The survival inventory screen with a live 3D player preview that looks at its anchor.',
  },
  {
    id: 'serverList',
    label: 'Server List',
    icon: IconUsers,
    zoom: 1.8,
    hint: 'A multiplayer server list entry with icon, MOTD, player count and ping.',
  },
  {
    id: 'bossBar',
    label: 'Boss Bar',
    icon: IconCrown,
    zoom: 3,
    hint: 'Boss health bar with colors and notched styles.',
  },
  {
    id: 'deathScreen',
    label: 'Death Screen',
    icon: IconSkull,
    zoom: 1.6,
    hint: 'Death title, score line and buttons — transparent or over your own screenshot.',
  },
];

const CHECKER: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg,#1b1b23 25%,transparent 25%),linear-gradient(-45deg,#1b1b23 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#1b1b23 75%),linear-gradient(-45deg,transparent 75%,#1b1b23 75%)',
  backgroundSize: '22px 22px',
  backgroundPosition: '0 0,0 11px,11px -11px,-11px 0',
};

const EXPORT_SCALES = [1, 2, 3, 4];

function revokeIfBlob(url: string | null) {
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const MinecraftUiGenerator = () => {
  const [scene, setScene] = useState<McUiKind>('inventory');
  const [configs, setConfigs] = useState<McUiConfigs>(() => structuredClone(DEFAULT_MC_UI_CONFIGS));
  const [hotbarEditSlot, setHotbarEditSlot] = useState(0);
  const [inventoryEditSlot, setInventoryEditSlot] = useState('inv0');
  const [exportScale, setExportScale] = useState(2);
  const [assetTick, setAssetTick] = useState(0);
  const [packSummary, setPackSummary] = useState<TexturePackSummary | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const [packBusy, setPackBusy] = useState(false);
  const [draggingAnchor, setDraggingAnchor] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const blobUrlsRef = useRef<Set<string>>(new Set());
  const assetVersion = useAssetVersion();
  const { items, error: itemsError } = useMcItems();

  const activeScene = SCENES.find((entry) => entry.id === scene) ?? SCENES[0];
  const previewResolution = clamp(Math.round(activeScene.zoom), 1, 4);

  const update = useCallback<UpdateMcUiConfig>((kind, patch) => {
    setConfigs((prev) => ({ ...prev, [kind]: { ...prev[kind], ...patch } }) as McUiConfigs);
  }, []);

  const requiredImages = useMemo(() => {
    const set = new Set<string>(BASE_ASSETS);
    configs.hotbar.slots.forEach((slot) => {
      if (slot.item) set.add(slot.item);
    });
    Object.values(configs.inventory.slots).forEach((slot) => {
      if (slot.item) set.add(slot.item);
    });
    if (configs.inventory.skinSrc) set.add(configs.inventory.skinSrc);
    if (configs.serverList.iconSrc) set.add(configs.serverList.iconSrc);
    if (configs.deathScreen.backgroundSrc) set.add(configs.deathScreen.backgroundSrc);
    return [...set].sort();
  }, [
    configs.hotbar.slots,
    configs.inventory.slots,
    configs.inventory.skinSrc,
    configs.serverList.iconSrc,
    configs.deathScreen.backgroundSrc,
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
    const urls = blobUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const size = useMemo(() => getCanvasSize(scene, configs), [scene, configs]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const targetW = size.width * previewResolution;
    const targetH = size.height * previewResolution;
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawMcUi(scene, ctx, configs, previewResolution);
  }, [scene, configs, size.width, size.height, assetTick, assetVersion, previewResolution]);

  const logicalPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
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
      if (slot !== null) setHotbarEditSlot(slot);
    } else {
      const slot = inventorySlotAt(point.x, point.y);
      if (slot) setInventoryEditSlot(slot);
    }
  };

  const updateAnchorFromPointer = (clientX: number, clientY: number) => {
    const point = logicalPoint(clientX, clientY);
    if (!point) return;
    const anchorX = Math.round(clamp(point.x, PLAYER_BOX.x, PLAYER_BOX.x + PLAYER_BOX.width) * 2) / 2;
    const anchorY = Math.round(clamp(point.y, PLAYER_BOX.y, PLAYER_BOX.y + PLAYER_BOX.height) * 2) / 2;
    update('inventory', { anchorX, anchorY });
  };

  const handleUpload = async (target: UploadTarget, file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('Image is larger than 8 MB.');
      return;
    }
    const url = URL.createObjectURL(file);
    if (target === 'inventoryPlayer') {
      try {
        const img = await loadRawImage(url);
        const valid = img.naturalWidth === 64 && (img.naturalHeight === 64 || img.naturalHeight === 32);
        if (!valid) {
          URL.revokeObjectURL(url);
          toast.error('Skins must be 64×64 PNGs (or legacy 64×32 skins).');
          return;
        }
      } catch {
        URL.revokeObjectURL(url);
        toast.error('Could not read that skin image.');
        return;
      }
      blobUrlsRef.current.add(url);
      revokeIfBlob(configs.inventory.skinSrc);
      update('inventory', { skinSrc: url });
    } else if (target === 'serverIcon') {
      blobUrlsRef.current.add(url);
      revokeIfBlob(configs.serverList.iconSrc);
      update('serverList', { iconSrc: url });
    } else {
      blobUrlsRef.current.add(url);
      revokeIfBlob(configs.deathScreen.backgroundSrc);
      update('deathScreen', { backgroundSrc: url, showBackground: true });
    }
  };

  const handleClear = (target: UploadTarget) => {
    if (target === 'serverIcon') {
      revokeIfBlob(configs.serverList.iconSrc);
      update('serverList', { iconSrc: DEFAULT_SERVER_ICON });
    } else if (target === 'deathBackground') {
      revokeIfBlob(configs.deathScreen.backgroundSrc);
      update('deathScreen', { backgroundSrc: null });
    } else {
      revokeIfBlob(configs.inventory.skinSrc);
      update('inventory', { skinSrc: null });
    }
  };

  const handleFetchSkin = async (username: string) => {
    const name = username.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
      throw new Error('Enter a valid Minecraft username (3–16 letters, numbers or underscores).');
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
      throw new Error(`No Minecraft skin found for “${name}”. Check the username and try again.`);
    }

    const url = URL.createObjectURL(blob);
    try {
      const img = await loadRawImage(url);
      const valid = img.naturalWidth === 64 && (img.naturalHeight === 64 || img.naturalHeight === 32);
      if (!valid) {
        throw new Error('That player does not have a standard 64×64 Minecraft skin.');
      }
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error instanceof Error ? error : new Error('Could not read that skin image.');
    }
    blobUrlsRef.current.add(url);
    revokeIfBlob(configs.inventory.skinSrc);
    update('inventory', { skinSrc: url });
    toast.success(`Loaded the Minecraft skin for ${name}.`);
  };

  const handleServerFetch = async (address: string) => {
    const query = address.trim();
    if (!query) throw new Error('Enter a Minecraft server address.');

    let response: Response;
    try {
      response = await fetch(`/api/server-status?address=${encodeURIComponent(query)}`);
    } catch {
      throw new Error('Could not reach the server lookup service. Check your connection and try again.');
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
      throw new Error(`“${label}” appears to be offline or unreachable.`);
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

    revokeIfBlob(configs.serverList.iconSrc);
    update('serverList', {
      name: label,
      motd1: typeof motd[0] === 'string' ? motd[0] : '',
      motd2: typeof motd[1] === 'string' ? motd[1] : '',
      iconSrc: icon,
      players: String(Math.max(0, Math.trunc(Number(players.online ?? 0)) || 0)),
      maxPlayers: String(Math.max(0, Math.trunc(Number(players.max ?? 0)) || 0)),
      version: typeof payload.version === 'string' ? payload.version.slice(0, 24) : '',
      ping: Math.min(5, Math.max(1, Math.round(Number(payload.pingBars ?? 5)) || 5)),
    });
    toast.success(`Loaded server status for ${label}.`);
  };

  const handleApplyPack = async (file: File) => {
    setPackBusy(true);
    setPackError(null);
    try {
      const summary = await applyTexturePack(file);
      setPackSummary(summary);
      const icons = summary.flatIconCount + summary.cubeIconCount;
      toast.success(
        `Applied ${summary.name}: ${summary.uiCount} UI texture${summary.uiCount === 1 ? '' : 's'}, ${icons} item icon${icons === 1 ? '' : 's'} updated.`,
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
    toast.success('Texture pack removed — using default Minecraft 26.3 textures.');
  };

  const resetAll = () => {
    revokeIfBlob(configs.serverList.iconSrc);
    revokeIfBlob(configs.deathScreen.backgroundSrc);
    revokeIfBlob(configs.inventory.skinSrc);
    blobUrlsRef.current.clear();
    clearTexturePack();
    setPackSummary(null);
    setPackError(null);
    setConfigs(structuredClone(DEFAULT_MC_UI_CONFIGS));
    setHotbarEditSlot(0);
    setInventoryEditSlot('inv0');
    setExportScale(2);
    toast.success('Reset to Minecraft defaults.');
  };

  const exportPng = () => {
    const out = document.createElement('canvas');
    out.width = size.width * exportScale;
    out.height = size.height * exportScale;
    const ctx = out.getContext('2d');
    if (!ctx) {
      toast.error('Your browser could not create a canvas.');
      return;
    }
    drawMcUi(scene, ctx, configs, exportScale);
    out.toBlob((blob) => {
      if (!blob) {
        toast.error('PNG export failed.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `minecraft-${scene.replace(/([A-Z])/g, '-$1').toLowerCase()}-${out.width}x${out.height}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${out.width}×${out.height} transparent PNG`);
    }, 'image/png');
  };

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
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ml-auto h-9"
          onClick={resetAll}
        >
          <IconRefresh className="mr-1.5 h-4 w-4" /> Reset
        </Button>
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
                ref={canvasRef}
                onClick={handleCanvasClick}
                className={cn(
                  'block h-auto w-full [image-rendering:pixelated]',
                  (scene === 'hotbar' || scene === 'inventory') && 'cursor-pointer',
                )}
              />
              {scene === 'inventory' && (
                <button
                  type="button"
                  aria-label="Player look anchor — drag to move"
                  title="Player look anchor — drag to move"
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
              {size.width}×{size.height} native → {size.width * exportScale}×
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
            <h3 className="text-lg font-semibold">{activeScene.label}</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{activeScene.hint}</p>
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
};

export default MinecraftUiGenerator;
