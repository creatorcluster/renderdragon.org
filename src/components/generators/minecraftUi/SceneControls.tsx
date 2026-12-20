import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import {
  BOSS_BAR_COLORS,
  BOSS_BAR_STYLES,
  DEFAULT_ALEX_SKIN,
  DEFAULT_SERVER_ICON,
  DEFAULT_STEVE_SKIN,
  SIGN_WOODS,
  pingTexture,
} from '@/lib/mcUi/assets';
import { PLAYER_BOX } from '@/lib/mcUi/playerRenderer';
import type {
  BossBarColor,
  BossBarStyle,
  ChatMessage,
  McItemSlot,
  McUiConfigs,
  McUiKind,
  SignConfig,
} from '@/lib/mcUi/types';
import {
  IconChevronDown,
  IconChevronUp,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import {
  ColorField,
  ImageUploadButton,
  PropertySection,
  RangeField,
  TextAreaField,
  TextField,
  ToggleField,
  chipClass,
  SectionLabel,
} from './fields';
import { SlotButton, SlotEditor, type McItemEntry } from './ItemPicker';
import { AssetImg } from './AssetImg';

export type UpdateMcUiConfig = <K extends McUiKind>(
  kind: K,
  patch: Partial<McUiConfigs[K]>,
) => void;

export type UploadTarget = 'serverIcon' | 'deathBackground' | 'inventoryPlayer';

export interface SceneControlsProps {
  scene: McUiKind;
  configs: McUiConfigs;
  update: UpdateMcUiConfig;
  hotbarEditSlot: number;
  setHotbarEditSlot: (slot: number) => void;
  inventoryEditSlot: string;
  setInventoryEditSlot: (slot: string) => void;
  items: McItemEntry[];
  itemsError: string | null;
  onUpload: (target: UploadTarget, file: File) => void;
  onClear: (target: UploadTarget) => void;
  onFetchSkin: (username: string) => Promise<void>;
  onFetchServer: (address: string) => Promise<void>;
}

const BOSS_SWATCHES: Record<BossBarColor, string> = {
  red: '#b02e26',
  pink: '#f980bf',
  blue: '#3c44aa',
  green: '#5e7c16',
  yellow: '#fed83d',
  purple: '#8932b8',
  white: '#f9fffe',
};

const STYLE_LABELS: Record<BossBarStyle, string> = {
  solid: 'Solid',
  notched_6: 'Notched 6',
  notched_10: 'Notched 10',
  notched_12: 'Notched 12',
  notched_20: 'Notched 20',
};

const pretty = (value: string) =>
  value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

function CodeHint({ children }: { children: React.ReactNode }) {
  return (
    <p className="border border-border bg-background/40 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
      {children}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Boss bar                                                            */
/* ------------------------------------------------------------------ */

function BossBarControls({
  configs,
  update,
}: Pick<SceneControlsProps, 'configs' | 'update'>) {
  const config = configs.bossBar;
  return (
    <div>
      <PropertySection title="Title">
        <TextField
          label="Boss name"
          value={config.title}
          onChange={(title) => update('bossBar', { title })}
          placeholder="Ender Dragon"
        />
        <ColorField
          label="Title colour"
          value={config.titleColor}
          onChange={(titleColor) => update('bossBar', { titleColor })}
        />
        <div className="space-y-1.5">
          <Label>Text size</Label>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3].map((scale) => (
              <button
                key={scale}
                type="button"
                className={chipClass(config.textScale === scale)}
                onClick={() => update('bossBar', { textScale: scale })}
              >
                {scale}x
              </button>
            ))}
          </div>
        </div>
        <ToggleField
          label="Text shadow"
          checked={config.shadow}
          onCheckedChange={(shadow) => update('bossBar', { shadow })}
        />
      </PropertySection>

      <PropertySection title="Health bar">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Colour</Label>
          <div className="flex flex-wrap gap-1.5">
            {BOSS_BAR_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                title={pretty(color)}
                onClick={() => update('bossBar', { color })}
                className={cn(
                  'chamfer flex min-h-9 items-center gap-1.5 border px-2.5 py-1.5 text-xs capitalize transition-colors lg:min-h-0 lg:px-2 lg:py-1',
                  config.color === color
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                <span
                  className="inline-block h-3 w-3 border border-black/30"
                  style={{ background: BOSS_SWATCHES[color] }}
                />
                {color}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Style</Label>
          <div className="flex flex-wrap gap-1.5">
            {BOSS_BAR_STYLES.map((style) => (
              <button
                key={style}
                type="button"
                className={chipClass(config.style === style)}
                onClick={() => update('bossBar', { style })}
              >
                {STYLE_LABELS[style]}
              </button>
            ))}
          </div>
        </div>
        <RangeField
          label="Health"
          value={config.progress}
          min={0}
          max={100}
          onChange={(progress) => update('bossBar', { progress })}
          format={(value) => `${value}%`}
        />
      </PropertySection>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Chat                                                                */
/* ------------------------------------------------------------------ */

function ChatControls({
  configs,
  update,
}: Pick<SceneControlsProps, 'configs' | 'update'>) {
  const config = configs.chat;

  const setMessages = (messages: ChatMessage[]) => update('chat', { messages });
  const patchMessage = (id: string, patch: Partial<ChatMessage>) =>
    setMessages(config.messages.map((message) => (message.id === id ? { ...message, ...patch } : message)));
  const moveMessage = (index: number, direction: -1 | 1) => {
    const next = [...config.messages];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setMessages(next);
  };
  const removeMessage = (id: string) =>
    setMessages(config.messages.filter((message) => message.id !== id));
  const addMessage = () =>
    setMessages([
      ...config.messages,
      {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: 'New chat message',
        color: '#FFFFFF',
      },
    ]);

  return (
    <div>
      <PropertySection
        title="Messages"
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 px-3 text-xs lg:h-7 lg:px-2 lg:text-[11px]"
            onClick={addMessage}
          >
            <IconPlus className="mr-1 h-3 w-3" /> Add message
          </Button>
        }
      >
        <div className="space-y-2">
          {config.messages.map((message, index) => (
            <div key={message.id} className="space-y-2 border border-border bg-background/40 p-2.5">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-muted-foreground">#{index + 1}</span>
                <input
                  type="color"
                  aria-label={`Message ${index + 1} colour`}
                  value={/^#[0-9a-fA-F]{6}$/.test(message.color) ? message.color : '#ffffff'}
                  onChange={(event) => patchMessage(message.id, { color: event.target.value })}
                  className="h-9 w-10 cursor-pointer border border-border bg-background p-0.5 lg:h-8 lg:w-9"
                />
                <Input
                  value={message.color}
                  onChange={(event) => patchMessage(message.id, { color: event.target.value })}
                  className="h-9 w-24 bg-background/60 font-mono text-base md:text-base lg:h-8 lg:text-xs"
                  maxLength={7}
                  spellCheck={false}
                />
                <div className="ml-auto flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 lg:h-7 lg:w-7"
                    disabled={index === 0}
                    aria-label="Move message up"
                    onClick={() => moveMessage(index, -1)}
                  >
                    <IconChevronUp className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 lg:h-7 lg:w-7"
                    disabled={index === config.messages.length - 1}
                    aria-label="Move message down"
                    onClick={() => moveMessage(index, 1)}
                  >
                    <IconChevronDown className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-destructive lg:h-7 lg:w-7"
                    aria-label="Remove message"
                    onClick={() => removeMessage(message.id)}
                  >
                    <IconTrash className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <TextAreaField
                value={message.text}
                onChange={(text) => patchMessage(message.id, { text })}
                placeholder="Message text — press Enter for a new line"
                rows={2}
                maxLength={256}
              />
            </div>
          ))}
        </div>
        <CodeHint>
          Format text with Minecraft codes: <code className="text-foreground">&amp;a</code> colour,{' '}
          <code className="text-foreground">&amp;l</code> bold,{' '}
          <code className="text-foreground">&amp;n</code> underline,{' '}
          <code className="text-foreground">&amp;m</code> strikethrough,{' '}
          <code className="text-foreground">&amp;r</code> reset, or{' '}
          <code className="text-foreground">&amp;#RRGGBB</code> for hex colours.
        </CodeHint>
      </PropertySection>

      <PropertySection title="Layout">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Text size</Label>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3].map((scale) => (
              <button
                key={scale}
                type="button"
                className={chipClass(config.textScale === scale)}
                onClick={() => update('chat', { textScale: scale })}
              >
                {scale}x
              </button>
            ))}
          </div>
        </div>
        <RangeField
          label="Background opacity"
          value={config.backgroundOpacity}
          min={0}
          max={100}
          onChange={(backgroundOpacity) => update('chat', { backgroundOpacity })}
          format={(value) => (value === 0 ? 'Transparent' : `${value}%`)}
        />
        <ToggleField
          label="Text shadow"
          checked={config.shadow}
          onCheckedChange={(shadow) => update('chat', { shadow })}
        />
        <p className="text-[11px] text-muted-foreground">
          Set background opacity to 0 for a pure transparent text PNG.
        </p>
      </PropertySection>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sign                                                                */
/* ------------------------------------------------------------------ */

function SignControls({
  configs,
  update,
}: Pick<SceneControlsProps, 'configs' | 'update'>) {
  const config = configs.sign;
  const setLine = (index: number, value: string) => {
    const lines = [...config.lines] as SignConfig['lines'];
    lines[index] = value;
    update('sign', { lines });
  };
  return (
    <div>
      <PropertySection title="Wood type">
        <div className="flex flex-wrap gap-1.5">
          {SIGN_WOODS.map((wood) => (
            <button
              key={wood}
              type="button"
              className={chipClass(config.wood === wood)}
              onClick={() => update('sign', { wood })}
            >
              {pretty(wood)}
            </button>
          ))}
        </div>
      </PropertySection>

      <PropertySection title="Text">
        {config.lines.map((line, index) => (
          <TextField
            key={index}
            label={`Line ${index + 1}`}
            value={line}
            onChange={(value) => setLine(index, value)}
            maxLength={45}
            placeholder={`Sign line ${index + 1}`}
          />
        ))}
        <CodeHint>
          Sign text is drawn with the real Minecraft bitmap font at its native pixel size. Lines that
          are too long are clipped by the board, and colour codes such as{' '}
          <code className="text-foreground">&amp;0</code> work too.
        </CodeHint>
      </PropertySection>

      <PropertySection title="Style">
        <ColorField
          label="Text colour"
          value={config.textColor}
          onChange={(textColor) => update('sign', { textColor })}
        />
        <ToggleField
          label="Text shadow"
          checked={config.shadow}
          onCheckedChange={(shadow) => update('sign', { shadow })}
        />
        <p className="text-[11px] text-muted-foreground">
          The sign board is exported on a transparent background. Only the sign itself is opaque.
        </p>
      </PropertySection>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hotbar + HUD                                                        */
/* ------------------------------------------------------------------ */

const HOTBAR_SLOT_NAMES = Array.from({ length: 9 }, (_, i) => `Hotbar slot ${i + 1}`);

function HotbarControls({
  configs,
  update,
  hotbarEditSlot,
  setHotbarEditSlot,
  items,
  itemsError,
}: Pick<
  SceneControlsProps,
  'configs' | 'update' | 'hotbarEditSlot' | 'setHotbarEditSlot' | 'items' | 'itemsError'
>) {
  const config = configs.hotbar;
  const editSlot = config.slots[hotbarEditSlot] ?? { item: null, count: 1 };

  const setSlot = (index: number, slot: McItemSlot) => {
    const slots = config.slots.map((current, i) => (i === index ? slot : current));
    update('hotbar', { slots });
  };

  return (
    <div>
      <PropertySection title="Hotbar slots">
        <div className="grid grid-cols-9 gap-1">
          {config.slots.map((slot, index) => (
            <SlotButton
              key={index}
              slot={slot}
              label={HOTBAR_SLOT_NAMES[index]}
              active={hotbarEditSlot === index}
              selected={config.selectedSlot === index}
              onClick={() => setHotbarEditSlot(index)}
            />
          ))}
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Highlighted slot</Label>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: 9 }, (_, index) => (
              <button
                key={index}
                type="button"
                className={cn(chipClass(config.selectedSlot === index), 'min-w-8 px-2')}
                onClick={() => update('hotbar', { selectedSlot: index })}
              >
                {index + 1}
              </button>
            ))}
          </div>
        </div>
        <SlotEditor
          slotLabel={`Editing — ${HOTBAR_SLOT_NAMES[hotbarEditSlot]}`}
          slot={editSlot}
          items={items}
          itemsError={itemsError}
          onSetItem={(path) => setSlot(hotbarEditSlot, { item: path, count: editSlot.count || 1 })}
          onSetCount={(count) => setSlot(hotbarEditSlot, { ...editSlot, count })}
          onClear={() => setSlot(hotbarEditSlot, { item: null, count: 1 })}
        />
      </PropertySection>

      <PropertySection title="Status bars">
        <div className="space-y-2">
          <ToggleField
            label="Health hearts"
            checked={config.showHearts}
            onCheckedChange={(showHearts) => update('hotbar', { showHearts })}
          />
          {config.showHearts && (
            <RangeField
              label="Health"
              value={config.health}
              min={0}
              max={20}
              onChange={(health) => update('hotbar', { health })}
              format={(value) => `${value} / 20 (${value / 2} hearts)`}
            />
          )}
          {config.showHearts && (
            <ToggleField
              label="Hardcore hearts"
              checked={config.hardcore}
              onCheckedChange={(hardcore) => update('hotbar', { hardcore })}
            />
          )}
        </div>

        <div className="space-y-2 border-t border-border/60 pt-3">
          <ToggleField
            label="Food / hunger"
            checked={config.showFood}
            onCheckedChange={(showFood) => update('hotbar', { showFood })}
          />
          {config.showFood && (
            <RangeField
              label="Food level"
              value={config.food}
              min={0}
              max={20}
              onChange={(food) => update('hotbar', { food })}
              format={(value) => `${value} / 20 (${value / 2} drumsticks)`}
            />
          )}
        </div>

        <div className="space-y-2 border-t border-border/60 pt-3">
          <ToggleField
            label="Armor bar"
            checked={config.showArmor}
            onCheckedChange={(showArmor) => update('hotbar', { showArmor })}
          />
          {config.showArmor && (
            <RangeField
              label="Armor"
              value={config.armor}
              min={0}
              max={20}
              onChange={(armor) => update('hotbar', { armor })}
              format={(value) => `${value} / 20`}
            />
          )}
        </div>

        <div className="space-y-2 border-t border-border/60 pt-3">
          <ToggleField
            label="Experience bar"
            checked={config.showXp}
            onCheckedChange={(showXp) => update('hotbar', { showXp })}
          />
          {config.showXp && (
            <>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="xp-level">Level</Label>
                <Input
                  id="xp-level"
                  type="number"
                  min={0}
                  max={999}
                  value={config.xpLevel}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    update('hotbar', {
                      xpLevel: Number.isFinite(next) ? Math.min(999, Math.max(0, Math.floor(next))) : 0,
                    });
                  }}
                  className="h-10 w-24 bg-background/60 text-base md:text-base lg:h-9 lg:text-sm"
                />
              </div>
              <RangeField
                label="Bar progress"
                value={config.xpProgress}
                min={0}
                max={100}
                onChange={(xpProgress) => update('hotbar', { xpProgress })}
                format={(value) => `${value}%`}
              />
            </>
          )}
        </div>
      </PropertySection>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Server list                                                         */
/* ------------------------------------------------------------------ */

function ServerListControls({
  configs,
  update,
  onUpload,
  onClear,
  onFetchServer,
}: Pick<SceneControlsProps, 'configs' | 'update' | 'onUpload' | 'onClear' | 'onFetchServer'>) {
  const [address, setAddress] = useState('');
  const [fetching, setFetching] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const config = configs.serverList;

  const fetchServer = () => {
    if (fetching || !address.trim()) return;
    setFetching(true);
    setServerError(null);
    onFetchServer(address)
      .catch((error: unknown) => {
        setServerError(error instanceof Error ? error.message : 'Could not fetch that server.');
      })
      .finally(() => setFetching(false));
  };

  return (
    <div>
      <PropertySection title="Fetch from server">
        <div className="flex gap-2">
          <Input
            id="mc-server-address"
            aria-label="Minecraft server address"
            value={address}
            onChange={(event) => {
              setAddress(event.target.value);
              if (serverError) setServerError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                fetchServer();
              }
            }}
            placeholder="play.example.com or :25565"
            autoComplete="off"
            spellCheck={false}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 shrink-0"
            disabled={fetching || !address.trim()}
            onClick={fetchServer}
          >
            {fetching ? 'Fetching…' : 'Fetch server'}
          </Button>
        </div>
        {serverError && <p className="text-[11px] leading-relaxed text-destructive">{serverError}</p>}
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Enter a server address to load its live icon, MOTD, player counts, version and ping. You
          can edit every field afterwards.
        </p>
      </PropertySection>

      <PropertySection title="Server entry">
        <TextField
          label="Server name"
          value={config.name}
          onChange={(name) => update('serverList', { name })}
          placeholder="My Minecraft Server"
        />
        <TextAreaField
          label="MOTD line 1"
          value={config.motd1}
          onChange={(motd1) => update('serverList', { motd1 })}
          rows={2}
          placeholder="A Minecraft Server"
        />
        <TextAreaField
          label="MOTD line 2"
          value={config.motd2}
          onChange={(motd2) => update('serverList', { motd2 })}
          rows={2}
          placeholder="Join today!"
        />
        <CodeHint>
          Colour the name and MOTD with Minecraft codes:{' '}
          <code className="text-foreground">&amp;a</code>–<code className="text-foreground">&amp;f</code>,{' '}
          <code className="text-foreground">&amp;l</code> bold,{' '}
          <code className="text-foreground">&amp;o</code> italic, or{' '}
          <code className="text-foreground">&amp;#RRGGBB</code>.
        </CodeHint>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Players online"
            value={config.players}
            onChange={(players) => update('serverList', { players })}
            maxLength={12}
          />
          <TextField
            label="Max players"
            value={config.maxPlayers}
            onChange={(maxPlayers) => update('serverList', { maxPlayers })}
            maxLength={12}
          />
        </div>
        <TextField
          label="Version label"
          value={config.version}
          onChange={(version) => update('serverList', { version })}
          maxLength={24}
          placeholder="26.3"
        />
      </PropertySection>

      <PropertySection title="Connection">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Ping</Label>
          <div className="flex flex-wrap gap-1.5">
            {[0, 1, 2, 3, 4, 5].map((level) => (
              <button
                key={level}
                type="button"
                title={level === 0 ? 'Unreachable / offline' : `${level} / 5 bars`}
                onClick={() => update('serverList', { ping: level })}
                className={cn(
                  chipClass(config.ping === level),
                  'flex h-9 items-center justify-center gap-1.5 px-2',
                )}
              >
                <AssetImg
                  src={pingTexture(level)}
                  alt=""
                  className="h-4 w-5 object-contain"
                  style={{ imageRendering: 'pixelated' }}
                />
                <span className="text-[10px]">{level === 0 ? 'Offline' : level}</span>
              </button>
            ))}
          </div>
        </div>
        <RangeField
          label="Panel opacity"
          value={config.panelOpacity}
          min={0}
          max={100}
          onChange={(panelOpacity) => update('serverList', { panelOpacity })}
          format={(value) => (value === 0 ? 'Transparent' : `${value}%`)}
        />
      </PropertySection>

      <PropertySection title="Server icon">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-border bg-background">
            <AssetImg
              src={config.iconSrc || DEFAULT_SERVER_ICON}
              alt=""
              className="h-full w-full object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <ImageUploadButton
              label="Upload icon"
              onFile={(file) => onUpload('serverIcon', file)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs lg:h-8 lg:px-2.5"
              onClick={() => onClear('serverIcon')}
              disabled={config.iconSrc === DEFAULT_SERVER_ICON}
            >
              Default
            </Button>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Square images work best (64×64 or 128×128). The icon is rendered at the vanilla 32×32
          entry size.
        </p>
      </PropertySection>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Death screen                                                        */
/* ------------------------------------------------------------------ */

function DeathScreenControls({
  configs,
  update,
  onUpload,
  onClear,
}: Pick<SceneControlsProps, 'configs' | 'update' | 'onUpload' | 'onClear'>) {
  const config = configs.deathScreen;
  return (
    <div>
      <PropertySection title="Text">
        <TextField
          label="Title"
          value={config.title}
          onChange={(title) => update('deathScreen', { title })}
          placeholder="You Died!"
        />
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Title size</Label>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4].map((scale) => (
              <button
                key={scale}
                type="button"
                className={chipClass(config.titleScale === scale)}
                onClick={() => update('deathScreen', { titleScale: scale })}
              >
                {scale}x
              </button>
            ))}
          </div>
        </div>
        <ColorField
          label="Title colour"
          value={config.titleColor}
          onChange={(titleColor) => update('deathScreen', { titleColor })}
        />
        <TextField
          label="Subtitle"
          value={config.subtitle}
          onChange={(subtitle) => update('deathScreen', { subtitle })}
          placeholder="Optional death message"
        />
        <TextField
          label="Score line"
          value={config.score}
          onChange={(score) => update('deathScreen', { score })}
          placeholder="Score: 0"
        />
      </PropertySection>

      <PropertySection title="Buttons">
        <ToggleField
          label="Show buttons"
          checked={config.showButtons}
          onCheckedChange={(showButtons) => update('deathScreen', { showButtons })}
        />
        {config.showButtons && (
          <>
            <TextField
              label="Top button"
              value={config.button1}
              onChange={(button1) => update('deathScreen', { button1 })}
              placeholder="Respawn"
            />
            <TextField
              label="Bottom button"
              value={config.button2}
              onChange={(button2) => update('deathScreen', { button2 })}
              placeholder="Title Screen"
            />
            <ColorField
              label="Button text colour"
              value={config.buttonTextColor}
              onChange={(buttonTextColor) => update('deathScreen', { buttonTextColor })}
            />
          </>
        )}
      </PropertySection>

      <PropertySection title="Background tint">
        <ToggleField
          label="Show background & red tint"
          checked={config.showBackground}
          onCheckedChange={(showBackground) => update('deathScreen', { showBackground })}
        />
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden border border-border bg-background">
            {config.backgroundSrc ? (
              <img src={config.backgroundSrc} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="text-[10px] text-muted-foreground">No screenshot</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <ImageUploadButton
              label="Upload screenshot"
              onFile={(file) => onUpload('deathBackground', file)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs lg:h-8 lg:px-2.5"
              onClick={() => onClear('deathBackground')}
              disabled={!config.backgroundSrc}
            >
              Remove
            </Button>
          </div>
        </div>
        {config.showBackground && (
          <>
            <ColorField
              label="Tint colour"
              value={config.tintColor}
              onChange={(tintColor) => update('deathScreen', { tintColor })}
            />
            <RangeField
              label="Tint opacity"
              value={config.tintOpacity}
              min={0}
              max={100}
              onChange={(tintOpacity) => update('deathScreen', { tintOpacity })}
              format={(value) => `${value}%`}
            />
          </>
        )}
        <p className="text-[11px] text-muted-foreground">
          Turn the background off for a fully transparent PNG containing only the death screen text
          and buttons. Upload a game screenshot to recreate the full red-tinted death overlay.
        </p>
      </PropertySection>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */

const ARMOR_SLOTS = ['armor0', 'armor1', 'armor2', 'armor3', 'offhand'];
const CRAFT_SLOTS = ['craft0', 'craft1', 'craft2', 'craft3', 'result'];
const INV_SLOTS = Array.from({ length: 27 }, (_, i) => `inv${i}`);
const INV_HOTBAR_SLOTS = Array.from({ length: 9 }, (_, i) => `hotbar${i}`);

const SLOT_LABELS: Record<string, string> = {
  armor0: 'Helmet',
  armor1: 'Chestplate',
  armor2: 'Leggings',
  armor3: 'Boots',
  offhand: 'Offhand',
  craft0: 'Crafting 1',
  craft1: 'Crafting 2',
  craft2: 'Crafting 3',
  craft3: 'Crafting 4',
  result: 'Crafting result',
  ...Object.fromEntries(Array.from({ length: 27 }, (_, i) => [`inv${i}`, `Inventory slot ${i + 1}`])),
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`hotbar${i}`, `Hotbar slot ${i + 1}`])),
};

function InventoryControls({
  configs,
  update,
  inventoryEditSlot,
  setInventoryEditSlot,
  items,
  itemsError,
  onUpload,
  onClear,
  onFetchSkin,
}: Pick<
  SceneControlsProps,
  | 'configs'
  | 'update'
  | 'inventoryEditSlot'
  | 'setInventoryEditSlot'
  | 'items'
  | 'itemsError'
  | 'onUpload'
  | 'onClear'
  | 'onFetchSkin'
>) {
  const [username, setUsername] = useState('');
  const [fetchingSkin, setFetchingSkin] = useState(false);
  const [skinError, setSkinError] = useState<string | null>(null);
  const config = configs.inventory;
  const editSlot = config.slots[inventoryEditSlot] ?? { item: null, count: 1 };

  const setSlot = (id: string, slot: McItemSlot) =>
    update('inventory', { slots: { ...config.slots, [id]: slot } });

  const fetchSkin = () => {
    if (fetchingSkin || !username.trim()) return;
    setFetchingSkin(true);
    setSkinError(null);
    onFetchSkin(username)
      .catch((error: unknown) => {
        setSkinError(error instanceof Error ? error.message : 'Could not fetch that skin.');
      })
      .finally(() => setFetchingSkin(false));
  };

  const renderSlot = (id: string) => (
    <SlotButton
      key={id}
      slot={config.slots[id]}
      label={SLOT_LABELS[id] ?? id}
      active={inventoryEditSlot === id}
      onClick={() => setInventoryEditSlot(id)}
    />
  );

  return (
    <div>
      <PropertySection title="Item slots">
        <div className="space-y-3">
        <SectionLabel>Armor &amp; offhand</SectionLabel>
        <div className="grid grid-cols-9 gap-1">{ARMOR_SLOTS.map(renderSlot)}</div>

        <SectionLabel>Crafting</SectionLabel>
        <div className="grid grid-cols-9 gap-1">{CRAFT_SLOTS.map(renderSlot)}</div>

        <SectionLabel>Inventory</SectionLabel>
        <div className="grid grid-cols-9 gap-1">{INV_SLOTS.map(renderSlot)}</div>

        <SectionLabel>Hotbar</SectionLabel>
        <div className="grid grid-cols-9 gap-1">{INV_HOTBAR_SLOTS.map(renderSlot)}</div>

        <SlotEditor
          slotLabel={`Editing — ${SLOT_LABELS[inventoryEditSlot] ?? inventoryEditSlot}`}
          slot={editSlot}
          items={items}
          itemsError={itemsError}
          onSetItem={(path) => setSlot(inventoryEditSlot, { item: path, count: editSlot.count || 1 })}
          onSetCount={(count) => setSlot(inventoryEditSlot, { ...editSlot, count })}
          onClear={() => setSlot(inventoryEditSlot, { item: null, count: 1 })}
        />
        </div>
      </PropertySection>

      <PropertySection title="Player model">
        <div className="flex items-start gap-3">
          <div className="relative h-16 w-16 shrink-0 overflow-hidden border border-border bg-background">
            <AssetImg
              src={config.skinSrc || (config.slim ? DEFAULT_ALEX_SKIN : DEFAULT_STEVE_SKIN)}
              alt="Player skin face"
              className="absolute max-w-none"
              style={{ width: 512, height: 'auto', left: -64, top: -64, imageRendering: 'pixelated' }}
            />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap gap-2">
              <ImageUploadButton
                label="Upload skin"
                onFile={(file) => onUpload('inventoryPlayer', file)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3 text-xs lg:h-8 lg:px-2.5"
                onClick={() => onClear('inventoryPlayer')}
                disabled={!config.skinSrc}
              >
                Default
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Uses the 64×64 Minecraft skin format (64×32 legacy skins are upgraded automatically).
              Leave empty for Steve (classic) or Alex (slim).
            </p>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mc-skin-username" className="text-xs font-medium text-muted-foreground">
            Minecraft username
          </Label>
          <div className="flex gap-2">
            <Input
              id="mc-skin-username"
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                if (skinError) setSkinError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  fetchSkin();
                }
              }}
              placeholder="e.g. Notch"
              maxLength={16}
              autoComplete="off"
              spellCheck={false}
              className="h-10 bg-background/60 text-base md:text-base lg:h-9 lg:text-sm"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 shrink-0 px-3 text-xs lg:h-9 lg:px-2.5"
              disabled={fetchingSkin || !username.trim()}
              onClick={fetchSkin}
            >
              {fetchingSkin ? 'Fetching…' : 'Fetch skin'}
            </Button>
          </div>
          {skinError && <p className="text-[11px] leading-relaxed text-destructive">{skinError}</p>}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Or type a Minecraft username to load that player&apos;s current skin.
          </p>
        </div>
        <ToggleField
          label="Slim arms (Alex model)"
          checked={config.slim}
          onCheckedChange={(slim) => update('inventory', { slim })}
        />
      </PropertySection>

      <PropertySection title="Look anchor">
        <div className="grid grid-cols-2 gap-3">
          <RangeField
            label="Anchor X"
            value={config.anchorX}
            min={PLAYER_BOX.x}
            max={PLAYER_BOX.x + PLAYER_BOX.width}
            step={0.5}
            onChange={(anchorX) => update('inventory', { anchorX })}
            format={(value) => value.toFixed(1)}
          />
          <RangeField
            label="Anchor Y"
            value={config.anchorY}
            min={PLAYER_BOX.y}
            max={PLAYER_BOX.y + PLAYER_BOX.height}
            step={0.5}
            onChange={(anchorY) => update('inventory', { anchorY })}
            format={(value) => value.toFixed(1)}
          />
        </div>
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          The player looks at the anchor target. Drag the marker on the inventory preview or use the
          Anchor X and Y sliders to move it.
        </p>
      </PropertySection>

      <PropertySection title="Worn armor">
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          The player wears the armor from the helmet, chestplate, leggings and boots slots. Use the
          armor slots above to change it. Only matching pieces are shown.
        </p>
        <ToggleField
          label="Enchantment glint"
          checked={config.enchantGlint}
          onCheckedChange={(enchantGlint) => update('inventory', { enchantGlint })}
        />
        {config.enchantGlint && (
          <>
            <ColorField
              label="Glint color"
              value={config.glintColor}
              onChange={(glintColor) => update('inventory', { glintColor })}
            />
            <RangeField
              label="Glint intensity"
              value={config.glintIntensity}
              min={0}
              max={100}
              onChange={(glintIntensity) => update('inventory', { glintIntensity })}
              format={(value) => `${value}%`}
            />
          </>
        )}
      </PropertySection>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dispatch                                                            */
/* ------------------------------------------------------------------ */

function SceneControls(props: SceneControlsProps) {
  switch (props.scene) {
    case 'bossBar':
      return <BossBarControls configs={props.configs} update={props.update} />;
    case 'chat':
      return <ChatControls configs={props.configs} update={props.update} />;
    case 'sign':
      return <SignControls configs={props.configs} update={props.update} />;
    case 'hotbar':
      return (
        <HotbarControls
          configs={props.configs}
          update={props.update}
          hotbarEditSlot={props.hotbarEditSlot}
          setHotbarEditSlot={props.setHotbarEditSlot}
          items={props.items}
          itemsError={props.itemsError}
        />
      );
    case 'serverList':
      return (
        <ServerListControls
          configs={props.configs}
          update={props.update}
          onUpload={props.onUpload}
          onClear={props.onClear}
          onFetchServer={props.onFetchServer}
        />
      );
    case 'deathScreen':
      return (
        <DeathScreenControls
          configs={props.configs}
          update={props.update}
          onUpload={props.onUpload}
          onClear={props.onClear}
        />
      );
    case 'inventory':
      return (
        <InventoryControls
          configs={props.configs}
          update={props.update}
          inventoryEditSlot={props.inventoryEditSlot}
          setInventoryEditSlot={props.setInventoryEditSlot}
          items={props.items}
          itemsError={props.itemsError}
          onUpload={props.onUpload}
          onClear={props.onClear}
          onFetchSkin={props.onFetchSkin}
        />
      );
  }
}

export default SceneControls;
