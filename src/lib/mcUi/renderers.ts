import {
  bossBarNotchTexture,
  bossBarTexture,
  getImage,
  INVENTORY_SLOT_RECTS,
  pingTexture,
  SERVER_LIST_BACKGROUND,
  signTexture,
  MC_UI_BASE,
} from './assets';
import { drawMcText, measureMcText } from './font';
import { PLAYER_BOX, renderInventoryPlayerCanvas } from './playerRenderer';
import { getCustomScreenLayout } from './screenTemplates';
import type {
  BossBarConfig,
  CanvasSizeOverrides,
  ChatConfig,
  CustomScreenButton,
  CustomScreenConfig,
  CustomScreenLayout,
  DeathScreenConfig,
  HotbarConfig,
  InventoryConfig,
  McItemSlot,
  McTextFont,
  McUiKind,
  ServerListConfig,
  SignConfig,
} from './types';

export interface CanvasSize {
  width: number;
  height: number;
}

export interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * High-resolution texture packs (e.g. 64x) ship UI art at several times the
 * logical GUI size. Only enable smoothing when such a texture is actually being
 * downscaled on the output canvas; vanilla pixel art stays crisp.
 */
function setTextureSmoothing(
  ctx: CanvasRenderingContext2D,
  sourceW: number,
  sourceH: number,
  destW: number,
  destH: number,
) {
  const transform = ctx.getTransform();
  const targetW = destW * Math.abs(transform.a || 1);
  const targetH = destH * Math.abs(transform.d || 1);
  const downscaling = sourceW > targetW * 1.01 || sourceH > targetH * 1.01;
  ctx.imageSmoothingEnabled = downscaling;
  ctx.imageSmoothingQuality = 'high';
}

function drawImageSlice(
  ctx: CanvasRenderingContext2D,
  src: string,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
) {
  const img = getImage(src);
  if (!img) return;
  setTextureSmoothing(ctx, sw, sh, dw, dh);
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawImageIfLoaded(
  ctx: CanvasRenderingContext2D,
  src: string,
  dx: number,
  dy: number,
  dw?: number,
  dh?: number,
) {
  const img = getImage(src);
  if (!img) return;
  if (dw === undefined || dh === undefined) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, dx, dy);
  } else {
    drawImageSlice(ctx, src, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  src: string,
  x: number,
  y: number,
  w: number,
  h: number,
  smoothing = true,
) {
  const img = getImage(src);
  if (!img) return;
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (img.naturalWidth - sw) / 2;
  const sy = (img.naturalHeight - sh) / 2;
  ctx.imageSmoothingEnabled = smoothing;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.imageSmoothingEnabled = false;
}

function drawTiledImage(
  ctx: CanvasRenderingContext2D,
  src: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const img = getImage(src);
  if (!img) return;
  // Vanilla menu backdrops are 16x16 tiles drawn at 2x. Higher resolution
  // texture packs keep their native tile size so detail is not lost.
  const tile = img.naturalWidth <= 16 ? 32 : img.naturalWidth;
  ctx.imageSmoothingEnabled = false;
  for (let ty = 0; ty < h; ty += tile) {
    for (let tx = 0; tx < w; tx += tile) {
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, x + tx, y + ty, tile, tile);
    }
  }
}

function hexToRgba(color: string, alpha: number): string {
  let hex = color.trim().replace('#', '');
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  const num = parseInt(hex, 16);
  const [r, g, b] = Number.isNaN(num) ? [0, 0, 0] : [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

function drawItemCount(
  ctx: CanvasRenderingContext2D,
  count: number,
  slotX: number,
  slotY: number,
  font: McTextFont,
) {
  if (!count || count <= 1) return;
  drawMcText(ctx, String(Math.min(999, Math.floor(count))), slotX + 16, slotY + 9, {
    color: '#FFFFFF',
    shadow: true,
    align: 'right',
    font,
  });
}

function drawItem(
  ctx: CanvasRenderingContext2D,
  slot: McItemSlot | undefined,
  slotX: number,
  slotY: number,
  font: McTextFont,
) {
  if (!slot?.item) return;
  drawImageIfLoaded(ctx, slot.item, slotX, slotY, 16, 16);
  drawItemCount(ctx, slot.count, slotX, slotY, font);
}

/* ------------------------------------------------------------------ */
/* Boss bar                                                            */
/* ------------------------------------------------------------------ */

export function bossBarSize(config: BossBarConfig, font: McTextFont = 'minecraft'): CanvasSize {
  const scale = clamp(config.textScale, 1, 3);
  const barY = Math.max(12, 8 * scale + 4);
  const titleWidth = config.title.trim()
    ? Math.ceil(measureMcText(config.title, { scale, font })) + 8
    : 0;
  return { width: Math.max(182, titleWidth), height: barY + 7 };
}

function drawBossBar(
  ctx: CanvasRenderingContext2D,
  config: BossBarConfig,
  size: CanvasSize,
  font: McTextFont,
) {
  const scale = clamp(config.textScale, 1, 3);
  const barY = Math.max(12, 8 * scale + 4);
  const barX = Math.round((size.width - 182) / 2);
  if (config.title.trim()) {
    drawMcText(ctx, config.title, size.width / 2, 0, {
      color: config.titleColor,
      shadow: config.shadow,
      scale,
      align: 'center',
      font,
    });
  }
  drawImageIfLoaded(ctx, bossBarTexture(config.color, 'background'), barX, barY, 182, 5);
  const pct = clamp(config.progress, 0, 100) / 100;
  const progressWidth = Math.round(182 * pct);
  const progressSrc = bossBarTexture(config.color, 'progress');
  const progress = getImage(progressSrc);
  if (progress && progressWidth > 0) {
    drawImageSlice(
      ctx,
      progressSrc,
      0,
      0,
      (progressWidth / 182) * progress.naturalWidth,
      progress.naturalHeight,
      barX,
      barY,
      progressWidth,
      5,
    );
  }
  // Notched styles in 1.20.2+ are a dark divider overlay drawn over the bar.
  if (config.style !== 'solid') {
    drawImageIfLoaded(ctx, bossBarNotchTexture(config.style), barX, barY, 182, 5);
  }
}

/* ------------------------------------------------------------------ */
/* Chat                                                                */
/* ------------------------------------------------------------------ */

interface ChatLine {
  text: string;
  color: string;
}

function chatLines(config: ChatConfig): ChatLine[] {
  const lines: ChatLine[] = [];
  for (const message of config.messages) {
    const parts = (message.text || '').split('\n');
    for (const part of parts) lines.push({ text: part, color: message.color || '#FFFFFF' });
  }
  if (lines.length === 0) lines.push({ text: '', color: '#FFFFFF' });
  return lines;
}

const CHAT_PAD_X = 4;

export function chatSize(config: ChatConfig, font: McTextFont = 'minecraft'): CanvasSize {
  const scale = clamp(config.textScale, 1, 3);
  const lines = chatLines(config);
  let maxWidth = 0;
  for (const line of lines) {
    maxWidth = Math.max(maxWidth, measureMcText(line.text, { scale, font }));
  }
  const lineHeight = 9 * scale;
  return {
    width: Math.max(16, Math.ceil(maxWidth) + CHAT_PAD_X * 2),
    height: Math.max(1, lines.length * lineHeight),
  };
}

function drawChat(
  ctx: CanvasRenderingContext2D,
  config: ChatConfig,
  _size: CanvasSize,
  font: McTextFont,
) {
  const scale = clamp(config.textScale, 1, 3);
  const lineHeight = 9 * scale;
  const opacity = clamp(config.backgroundOpacity, 0, 100) / 100;
  const lines = chatLines(config);
  lines.forEach((line, index) => {
    const y = index * lineHeight;
    const textWidth = Math.ceil(measureMcText(line.text, { scale, font }));
    // Modern Minecraft draws a translucent bar tightly behind each line.
    if (opacity > 0) {
      ctx.fillStyle = hexToRgba('#000000', opacity);
      ctx.fillRect(0, y, textWidth + CHAT_PAD_X * 2, lineHeight);
    }
    if (line.text) {
      drawMcText(ctx, line.text, CHAT_PAD_X, y, {
        color: line.color,
        shadow: config.shadow,
        scale,
        font,
      });
    }
  });
}

/* ------------------------------------------------------------------ */
/* Sign                                                                */
/* ------------------------------------------------------------------ */

export const SIGN_SIZE: CanvasSize = { width: 96, height: 104 };

export function signSize(): CanvasSize {
  // 24x26 sign texture at 4x, matching the original texel grid.
  return { ...SIGN_SIZE };
}

const SIGN_BOARD_HEIGHT = 48;
const SIGN_LINE_TOPS = [4, 14, 24, 34] as const;

function drawSign(
  ctx: CanvasRenderingContext2D,
  config: SignConfig,
  _size: CanvasSize,
  font: McTextFont,
) {
  drawImageIfLoaded(ctx, signTexture(config.wood), 0, 0, SIGN_SIZE.width, SIGN_SIZE.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SIGN_SIZE.width, SIGN_BOARD_HEIGHT);
  ctx.clip();
  config.lines.forEach((line, index) => {
    if (!line) return;
    const width = measureMcText(line, { font });
    // Integer pixel position keeps every glyph on the 4x texel grid, so the
    // bitmap font stays crisp instead of being fractionally resampled.
    const x = Math.floor((SIGN_SIZE.width - width) / 2);
    drawMcText(ctx, line, x, SIGN_LINE_TOPS[index], {
      color: config.textColor,
      shadow: config.shadow,
      scale: 1,
      font,
    });
  });
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Hotbar + HUD                                                        */
/* ------------------------------------------------------------------ */

const HOTBAR_WIDTH = 182;
const HOTBAR_OFFSET_X = 2;

interface HotbarLayout {
  width: number;
  height: number;
  armorY: number | null;
  heartsY: number | null;
  xpY: number | null;
  levelY: number | null;
  hotbarY: number;
}

function hotbarLayout(config: HotbarConfig): HotbarLayout {
  const showHearts = config.showHearts;
  const showFood = config.showFood;
  const hasHeartRow = showHearts || showFood;
  let cursor = 1;
  let armorY: number | null = null;
  let heartsY: number | null = null;
  let xpY: number | null = null;
  let levelY: number | null = null;

  if (config.showArmor) {
    armorY = cursor;
    cursor += 10;
  }
  if (hasHeartRow) {
    heartsY = cursor;
    cursor += 10;
  } else if (config.showXp) {
    cursor += 8;
  }
  if (config.showXp) {
    xpY = cursor;
    levelY = xpY - 8;
    cursor += 7;
  }
  const hotbarY = cursor;
  return {
    width: HOTBAR_WIDTH + HOTBAR_OFFSET_X * 2,
    height: hotbarY + 22 + 1,
    armorY,
    heartsY,
    xpY,
    levelY,
    hotbarY,
  };
}

export function hotbarSize(config: HotbarConfig): CanvasSize {
  const layout = hotbarLayout(config);
  return { width: layout.width, height: layout.height };
}

export const HOTBAR_SLOT_POINTS = Array.from({ length: 9 }, (_, i) => ({
  x: HOTBAR_OFFSET_X + 3 + i * 20 + 8,
  y: -1, // resolved at click time against the layout
  slot: i,
}));

export function hotbarSlotAt(config: HotbarConfig, x: number, y: number): number | null {
  const layout = hotbarLayout(config);
  const slotY = layout.hotbarY + 3;
  for (let i = 0; i < 9; i++) {
    const slotX = HOTBAR_OFFSET_X + 3 + i * 20;
    if (x >= slotX - 2 && x < slotX + 18 && y >= slotY - 3 && y < slotY + 18) return i;
  }
  return null;
}

export function hotbarSlotRect(config: HotbarConfig, index: number): CanvasRect {
  const layout = hotbarLayout(config);
  const slot = clamp(Math.floor(index), 0, 8);
  return {
    x: HOTBAR_OFFSET_X + 3 + slot * 20,
    y: layout.hotbarY + 3,
    width: 16,
    height: 16,
  };
}

function drawHotbar(
  ctx: CanvasRenderingContext2D,
  config: HotbarConfig,
  _size: CanvasSize,
  font: McTextFont,
) {
  const layout = hotbarLayout(config);
  const ox = HOTBAR_OFFSET_X;

  if (layout.armorY !== null) {
    const armor = clamp(config.armor, 0, 20);
    const customIcon = config.armorIconSrc ? getImage(config.armorIconSrc) : undefined;
    for (let i = 0; i < 10; i++) {
      const x = ox + 1 + i * 8;
      const y = layout.armorY;
      const full = armor >= (i + 1) * 2;
      const half = armor === i * 2 + 1;
      if (customIcon) {
        const drawCustom = (clipHalf: boolean) => {
          ctx.save();
          if (clipHalf) {
            ctx.beginPath();
            ctx.rect(x, y, 4.5, 9);
            ctx.clip();
          }
          setTextureSmoothing(
            ctx,
            customIcon.naturalWidth,
            customIcon.naturalHeight,
            9,
            9,
          );
          ctx.drawImage(customIcon, x, y, 9, 9);
          ctx.restore();
        };
        ctx.save();
        ctx.globalAlpha = 0.32;
        drawCustom(false);
        ctx.restore();
        if (full) drawCustom(false);
        else if (half) drawCustom(true);
      } else {
        drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/armor_empty.png`, x, y, 9, 9);
        if (full) {
          drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/armor_full.png`, x, y, 9, 9);
        } else if (half) {
          drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/armor_half.png`, x, y, 9, 9);
        }
      }
    }
  }

  if (config.showHearts && layout.heartsY !== null) {
    const health = clamp(config.health, 0, 20);
    const prefix = config.hardcore ? 'hardcore_' : '';
    const container = config.hardcore ? 'container_hardcore' : 'container';
    for (let i = 0; i < 10; i++) {
      const x = ox + 1 + i * 8;
      const y = layout.heartsY;
      drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/heart/${container}.png`, x, y, 9, 9);
      if (health >= (i + 1) * 2) {
        drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/heart/${prefix}full.png`, x, y, 9, 9);
      } else if (health === i * 2 + 1) {
        drawImageIfLoaded(
          ctx,
          `${MC_UI_BASE}/hud/heart/${config.hardcore ? 'hardcore_half' : 'half'}.png`,
          x,
          y,
          9,
          9,
        );
      }
    }
  }

  if (config.showFood && layout.heartsY !== null) {
    const food = clamp(config.food, 0, 20);
    for (let i = 0; i < 10; i++) {
      const x = ox + HOTBAR_WIDTH - 10 - i * 8;
      const y = layout.heartsY;
      drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/food_empty.png`, x, y, 9, 9);
      if (food >= (i + 1) * 2) {
        drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/food_full.png`, x, y, 9, 9);
      } else if (food === i * 2 + 1) {
        drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/food_half.png`, x, y, 9, 9);
      }
    }
  }

  if (config.showXp && layout.xpY !== null) {
    const xpBg = `${MC_UI_BASE}/hud/experience_bar_background.png`;
    drawImageIfLoaded(ctx, xpBg, ox, layout.xpY, HOTBAR_WIDTH, 5);
    const pct = clamp(config.xpProgress, 0, 100) / 100;
    const progressWidth = Math.round(HOTBAR_WIDTH * pct);
    const xpProgress = `${MC_UI_BASE}/hud/experience_bar_progress.png`;
    const progress = getImage(xpProgress);
    if (progress && progressWidth > 0) {
      drawImageSlice(
        ctx,
        xpProgress,
        0,
        0,
        (progressWidth / HOTBAR_WIDTH) * progress.naturalWidth,
        progress.naturalHeight,
        ox,
        layout.xpY,
        progressWidth,
        5,
      );
    }
    if (layout.levelY !== null && config.xpLevel > 0) {
      drawMcText(ctx, String(Math.floor(config.xpLevel)), ox + HOTBAR_WIDTH / 2, layout.levelY, {
        color: '#80FF20',
        shadow: true,
        align: 'center',
        font,
      });
    }
  }

  // Slots
  drawImageIfLoaded(ctx, `${MC_UI_BASE}/hud/hotbar.png`, ox, layout.hotbarY, HOTBAR_WIDTH, 22);
  const selected = clamp(Math.floor(config.selectedSlot), 0, 8);
  drawImageIfLoaded(
    ctx,
    `${MC_UI_BASE}/hud/hotbar_selection.png`,
    ox + selected * 20 - 1,
    layout.hotbarY - 1,
    24,
    23,
  );
  for (let i = 0; i < 9; i++) {
    const slotX = ox + 3 + i * 20;
    const slotY = layout.hotbarY + 3;
    drawItem(ctx, config.slots[i], slotX, slotY, font);
  }
}

/* ------------------------------------------------------------------ */
/* Server list                                                         */
/* ------------------------------------------------------------------ */

export const SERVER_LIST_ROW_HEIGHT = 44;

export function serverListSize(config?: Pick<ServerListConfig, 'entries'>): CanvasSize {
  const rows = Math.max(1, config?.entries.length ?? 1);
  return { width: 420, height: rows * SERVER_LIST_ROW_HEIGHT };
}

function drawServerListEntry(
  ctx: CanvasRenderingContext2D,
  entry: ServerListConfig['entries'][number],
  rowTop: number,
  size: CanvasSize,
  font: McTextFont,
) {
  const rowHeight = SERVER_LIST_ROW_HEIGHT;

  // Icon: the game draws it at 32x32.
  if (entry.iconSrc) {
    drawImageIfLoaded(ctx, entry.iconSrc, 6, rowTop + 6, 32, 32);
  }

  const textX = 46;
  const ping = pingTexture(entry.ping);
  const rightMargin = 8;
  const pingWidth = 10;
  const pingHeight = 8;
  const pingX = size.width - rightMargin - pingWidth;
  const playersText = `${entry.players}/${entry.maxPlayers}`;
  const playersWidth = measureMcText(playersText, { font });
  const versionWidth = entry.version ? measureMcText(entry.version, { font }) : 0;

  // Keep the name and MOTD from running underneath the player count and version.
  const topRight = pingX - 5 - playersWidth - 4;
  const clipLeftLines = (draw: () => void, rightEdge: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(textX - 2, rowTop, Math.max(0, rightEdge - textX + 2), rowHeight);
    ctx.clip();
    draw();
    ctx.restore();
  };
  if (entry.name) {
    clipLeftLines(
      () => drawMcText(ctx, entry.name, textX, rowTop + 7, { color: '#FFFFFF', shadow: true, font }),
      topRight,
    );
  }
  if (entry.motd1) {
    clipLeftLines(
      () => drawMcText(ctx, entry.motd1, textX, rowTop + 19, { color: '#AAAAAA', shadow: true, font }),
      topRight,
    );
  }
  if (entry.motd2) {
    const bottomRight = versionWidth > 0 ? size.width - rightMargin - versionWidth - 4 : size.width;
    clipLeftLines(
      () => drawMcText(ctx, entry.motd2, textX, rowTop + 28, { color: '#AAAAAA', shadow: true, font }),
      bottomRight,
    );
  }

  drawImageIfLoaded(ctx, ping, pingX, rowTop + 11, pingWidth, pingHeight);
  drawMcText(ctx, playersText, pingX - 5, rowTop + 10, {
    color: '#AAAAAA',
    shadow: true,
    align: 'right',
    font,
  });
  if (entry.version) {
    drawMcText(ctx, entry.version, size.width - rightMargin, rowTop + 27, {
      color: '#808080',
      shadow: true,
      align: 'right',
      font,
    });
  }
}

function drawServerList(
  ctx: CanvasRenderingContext2D,
  config: ServerListConfig,
  size: CanvasSize,
  font: McTextFont,
) {
  if (config.showBackground) {
    if (config.backgroundSrc) {
      drawCoverImage(ctx, config.backgroundSrc, 0, 0, size.width, size.height, true);
    } else {
      drawTiledImage(ctx, SERVER_LIST_BACKGROUND, 0, 0, size.width, size.height);
    }
    const tintOpacity = clamp(config.tintOpacity, 0, 100) / 100;
    if (tintOpacity > 0) {
      ctx.fillStyle = hexToRgba(config.tintColor, tintOpacity);
      ctx.fillRect(0, 0, size.width, size.height);
    }
  }

  ctx.fillStyle = hexToRgba('#000000', clamp(config.panelOpacity, 0, 100) / 100);
  ctx.fillRect(0, 0, size.width, size.height);

  const entries = config.entries.length > 0 ? config.entries : [];
  entries.forEach((entry, index) => {
    const rowTop = index * SERVER_LIST_ROW_HEIGHT;
    if (rowTop >= size.height) return;
    drawServerListEntry(ctx, entry, rowTop, size, font);
  });
}

/* ------------------------------------------------------------------ */
/* Death screen                                                        */
/* ------------------------------------------------------------------ */

export function deathScreenSize(): CanvasSize {
  return { width: 480, height: 270 };
}

function drawDeathScreen(
  ctx: CanvasRenderingContext2D,
  config: DeathScreenConfig,
  size: CanvasSize,
  font: McTextFont,
) {
  if (config.showBackground) {
    if (config.backgroundSrc) {
      drawCoverImage(ctx, config.backgroundSrc, 0, 0, size.width, size.height, true);
    } else {
      ctx.fillStyle = '#100808';
      ctx.fillRect(0, 0, size.width, size.height);
    }
    const tintOpacity = clamp(config.tintOpacity, 0, 100) / 100;
    if (tintOpacity > 0) {
      const gradient = ctx.createRadialGradient(
        size.width / 2,
        size.height / 2,
        size.height * 0.15,
        size.width / 2,
        size.height / 2,
        size.width * 0.72,
      );
      gradient.addColorStop(0, hexToRgba(config.tintColor, tintOpacity * 0.85));
      gradient.addColorStop(1, hexToRgba(config.tintColor, tintOpacity));
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size.width, size.height);
    }
  }

  const titleScale = clamp(config.titleScale, 1, 4);
  if (config.title) {
    drawMcText(ctx, config.title, size.width / 2, 58, {
      color: config.titleColor,
      shadow: true,
      scale: titleScale,
      align: 'center',
      font,
    });
  }
  if (config.subtitle) {
    const y = 58 + 8 * titleScale + 10;
    drawMcText(ctx, config.subtitle, size.width / 2, y, {
      color: '#FFFFFF',
      shadow: true,
      align: 'center',
      font,
    });
  }
  if (config.score) {
    const y = config.subtitle ? 58 + 8 * titleScale + 10 + 18 : 58 + 8 * titleScale + 16;
    drawMcText(ctx, config.score, size.width / 2, y, {
      color: '#FFFFFF',
      shadow: true,
      align: 'center',
      font,
    });
  }
  if (config.showButtons) {
    const buttonX = (size.width - 200) / 2;
    const buttons: { label: string; y: number }[] = [
      { label: config.button1, y: 160 },
      { label: config.button2, y: 184 },
    ];
    for (const button of buttons) {
      drawImageIfLoaded(ctx, `${MC_UI_BASE}/widget/button.png`, buttonX, button.y, 200, 20);
      if (button.label) {
        drawMcText(ctx, button.label, size.width / 2, button.y + 6, {
          color: config.buttonTextColor,
          shadow: true,
          align: 'center',
          font,
        });
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Custom screen                                                       */
/* ------------------------------------------------------------------ */

export function customScreenSize(): CanvasSize {
  return { width: 480, height: 270 };
}

interface PlacedScreenButton {
  button: CustomScreenButton;
  x: number;
  y: number;
  w: number;
  h: number;
}

function drawScreenButton(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  w: number,
  h: number,
  textColor: string,
  font: McTextFont,
) {
  const src = `${MC_UI_BASE}/widget/button.png`;
  const img = getImage(src);
  ctx.imageSmoothingEnabled = false;
  if (img) {
    const capSrc = Math.max(1, Math.min(img.naturalWidth / 2, (4 / 200) * img.naturalWidth));
    const capDst = Math.min(4, w / 2);
    const sh = img.naturalHeight;
    const midSrc = img.naturalWidth - capSrc * 2;
    const midDst = w - capDst * 2;
    ctx.drawImage(img, 0, 0, capSrc, sh, x, y, capDst, h);
    if (midSrc > 0 && midDst > 0) {
      ctx.drawImage(img, capSrc, 0, midSrc, sh, x + capDst, y, midDst, h);
    }
    ctx.drawImage(img, img.naturalWidth - capSrc, 0, capSrc, sh, x + w - capDst, y, capDst, h);
  } else {
    ctx.fillStyle = 'rgba(80, 80, 80, 0.85)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
  }
  if (label) {
    drawMcText(ctx, label, x + w / 2, y + Math.round((h - 8) / 2), {
      color: textColor,
      shadow: true,
      align: 'center',
      font,
    });
  }
}

function placeScreenButtons(
  buttons: CustomScreenButton[],
  layout: CustomScreenLayout,
  startY: number,
  size: CanvasSize,
): PlacedScreenButton[] {
  const cx = size.width / 2;
  if (layout === 'grid') {
    const gap = 8;
    const colW = Math.min(150, Math.max(60, (size.width - 32 - gap) / 2));
    const totalW = colW * 2 + gap;
    const left = Math.round(cx - totalW / 2);
    const fullW = Math.min(200, Math.max(80, size.width - 32));
    const placed: PlacedScreenButton[] = [];
    let y = startY;
    let col = 0;
    for (const button of buttons) {
      if (button.fullWidth) {
        if (col !== 0) {
          y += 28;
          col = 0;
        }
        placed.push({ button, x: Math.round(cx - fullW / 2), y, w: fullW, h: 20 });
        y += 28;
      } else {
        const x = col === 0 ? left : left + colW + gap;
        placed.push({ button, x, y, w: colW, h: 20 });
        col += 1;
        if (col >= 2) {
          col = 0;
          y += 28;
        }
      }
    }
    return placed;
  }
  if (layout === 'list') {
    const rowW = Math.min(420, Math.max(120, size.width - 32));
    return buttons.map((button, index) => ({
      button,
      x: Math.round(cx - rowW / 2),
      y: startY + index * 24,
      w: rowW,
      h: 20,
    }));
  }
  const w = Math.min(200, Math.max(80, size.width - 40));
  return buttons.map((button, index) => ({
    button,
    x: Math.round(cx - w / 2),
    y: startY + index * 28,
    w,
    h: 20,
  }));
}

function drawCustomScreen(
  ctx: CanvasRenderingContext2D,
  config: CustomScreenConfig,
  size: CanvasSize,
  font: McTextFont,
) {
  if (config.showBackground) {
    if (config.backgroundSrc) {
      drawCoverImage(ctx, config.backgroundSrc, 0, 0, size.width, size.height, true);
    } else {
      drawTiledImage(ctx, SERVER_LIST_BACKGROUND, 0, 0, size.width, size.height);
    }
    const tintOpacity = clamp(config.tintOpacity, 0, 100) / 100;
    if (tintOpacity > 0) {
      ctx.fillStyle = hexToRgba(config.tintColor, tintOpacity);
      ctx.fillRect(0, 0, size.width, size.height);
    }
  }

  const layout = getCustomScreenLayout(config.template);
  const cx = size.width / 2;
  const titleScale = clamp(Math.round(config.titleScale), 1, 3);
  const showIcon = config.showIcon && Boolean(config.iconSrc);
  const buttons = Array.isArray(config.buttons) ? config.buttons : [];
  let titleY = 12;
  let startY = 36;

  if (layout === 'menu') {
    if (showIcon && config.iconSrc) {
      drawImageIfLoaded(ctx, config.iconSrc, Math.round(cx - 16), 8, 32, 32);
    }
    titleY = showIcon ? 48 : config.template === 'mainMenu' ? 22 : 12;
    let headerBottom = titleY;
    if (config.showTitle && config.title.trim()) {
      drawMcText(ctx, config.title, cx, titleY, {
        color: config.titleColor,
        shadow: true,
        scale: titleScale,
        align: 'center',
        font,
      });
      headerBottom = titleY + titleScale * 8;
      if (config.showSplash && config.splashText.trim()) {
        const titleWidth = measureMcText(config.title, { scale: titleScale, font });
        const splashX = Math.min(
          Math.max(0, size.width - 96),
          Math.round(cx + titleWidth / 2 - 8),
        );
        const splashY = titleY + Math.round(titleScale * 4);
        ctx.save();
        ctx.translate(splashX, splashY);
        ctx.rotate(-0.22);
        drawMcText(ctx, config.splashText, 0, 0, { color: '#FFFF00', shadow: true, font });
        ctx.restore();
      }
    }
    if (config.subtitle.trim()) {
      const subY = headerBottom + 8;
      drawMcText(ctx, config.subtitle, cx, subY, {
        color: config.textColor,
        shadow: true,
        align: 'center',
        font,
      });
      headerBottom = subY + 10;
    }
    const preferred =
      config.template === 'mainMenu' ? Math.round(size.height * 0.34) : Math.round(size.height * 0.3);
    startY = Math.max(headerBottom + (config.showSplash ? 14 : 12), preferred);
  } else if (layout === 'grid') {
    if (showIcon && config.iconSrc) {
      drawImageIfLoaded(ctx, config.iconSrc, Math.round(cx - 16), 4, 32, 32);
    }
    titleY = showIcon ? 42 : 10;
    let headerBottom = titleY;
    if (config.showTitle && config.title.trim()) {
      drawMcText(ctx, config.title, cx, titleY, {
        color: config.titleColor,
        shadow: true,
        scale: titleScale,
        align: 'center',
        font,
      });
      headerBottom = titleY + titleScale * 8;
    }
    if (config.subtitle.trim()) {
      const subY = headerBottom + 4;
      drawMcText(ctx, config.subtitle, cx, subY, {
        color: config.textColor,
        shadow: true,
        align: 'center',
        font,
      });
      headerBottom = subY + 10;
    }
    startY = headerBottom + 10;
  } else if (layout === 'list') {
    if (showIcon && config.iconSrc) {
      drawImageIfLoaded(ctx, config.iconSrc, Math.round(cx - 16), 4, 32, 32);
    }
    titleY = showIcon ? 42 : 10;
    let headerBottom = titleY;
    if (config.showTitle && config.title.trim()) {
      drawMcText(ctx, config.title, cx, titleY, {
        color: config.titleColor,
        shadow: true,
        scale: titleScale,
        align: 'center',
        font,
      });
      headerBottom = titleY + titleScale * 8;
    }
    if (config.subtitle.trim()) {
      const subY = headerBottom + 2;
      drawMcText(ctx, config.subtitle, cx, subY, {
        color: config.textColor,
        shadow: true,
        align: 'center',
        font,
      });
      headerBottom = subY + 10;
    }
    startY = headerBottom + 10;
    if (buttons.length > 0) {
      const rowW = Math.min(420, Math.max(120, size.width - 32));
      const panelX = Math.round(cx - rowW / 2) - 4;
      const panelY = startY - 4;
      const panelW = rowW + 8;
      const panelH = Math.min(size.height - panelY - 4, buttons.length * 24 + 4);
      if (panelH > 0) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fillRect(panelX, panelY, panelW, panelH);
      }
    }
  } else {
    if (showIcon && config.iconSrc) {
      const iconY = Math.max(10, Math.round(size.height * 0.14));
      drawImageIfLoaded(ctx, config.iconSrc, Math.round(cx - 16), iconY, 32, 32);
    }
    titleY = Math.round(size.height * 0.28) + (showIcon ? 10 : 0);
    let headerBottom = titleY;
    if (config.showTitle && config.title.trim()) {
      drawMcText(ctx, config.title, cx, titleY, {
        color: config.titleColor,
        shadow: true,
        scale: titleScale,
        align: 'center',
        font,
      });
      headerBottom = titleY + titleScale * 8;
    }
    if (config.subtitle.trim()) {
      const subY = headerBottom + 8;
      drawMcText(ctx, config.subtitle, cx, subY, {
        color: config.textColor,
        shadow: true,
        align: 'center',
        font,
      });
      headerBottom = subY + 10;
    }
    startY = headerBottom + 16;
  }

  for (const placed of placeScreenButtons(buttons, layout, startY, size)) {
    if (placed.y + placed.h < 0 || placed.y > size.height) continue;
    drawScreenButton(
      ctx,
      placed.button.label,
      placed.x,
      placed.y,
      placed.w,
      placed.h,
      config.buttonTextColor,
      font,
    );
  }

  if (config.showFooter) {
    const footerY = size.height - 13;
    if (config.footerLeft.trim()) {
      drawMcText(ctx, config.footerLeft, 6, footerY, {
        color: config.textColor,
        shadow: true,
        font,
      });
    }
    if (config.footerRight.trim()) {
      drawMcText(ctx, config.footerRight, size.width - 6, footerY, {
        color: config.textColor,
        shadow: true,
        align: 'right',
        font,
      });
    }
  }
}

/* ------------------------------------------------------------------ */
/* Inventory                                                           */
/* ------------------------------------------------------------------ */

export function inventorySize(): CanvasSize {
  return { width: 176, height: 166 };
}

export function inventorySlotAt(x: number, y: number): string | null {
  for (const [id, rect] of Object.entries(INVENTORY_SLOT_RECTS)) {
    if (x >= rect.x - 1 && x < rect.x + 17 && y >= rect.y - 1 && y < rect.y + 17) return id;
  }
  return null;
}

function drawInventory(
  ctx: CanvasRenderingContext2D,
  config: InventoryConfig,
  size: CanvasSize,
  resolution: number,
  font: McTextFont,
) {
  // The inventory sheet is a 256x256 texture whose GUI only occupies the top-left
  // 176x166. Higher-resolution packs (e.g. 64x) keep that layout scaled up, so
  // the source rectangle has to scale with the image's real pixel size.
  const inventorySrc = `${MC_UI_BASE}/container/inventory.png`;
  const inventoryTexture = getImage(inventorySrc);
  if (inventoryTexture) {
    const sheetScaleX = inventoryTexture.naturalWidth / 256;
    const sheetScaleY = inventoryTexture.naturalHeight / 256;
    drawImageSlice(
      ctx,
      inventorySrc,
      0,
      0,
      176 * sheetScaleX,
      166 * sheetScaleY,
      0,
      0,
      176,
      166,
    );
  }

  // The vanilla sheet has a solid black player-preview box; clear it and render
  // the 3D player model using the same transforms as InventoryScreen.
  ctx.clearRect(PLAYER_BOX.x, PLAYER_BOX.y, PLAYER_BOX.width, PLAYER_BOX.height);
  const playerCanvas = renderInventoryPlayerCanvas({
    lookX: config.anchorX,
    lookY: config.anchorY,
    slim: config.slim,
    skinSrc: config.skinSrc,
    armorItems: ['armor0', 'armor1', 'armor2', 'armor3'].map((id) => config.slots[id]?.item ?? null),
    enchantGlint: config.enchantGlint,
    glintIntensity: config.glintIntensity,
    glintColor: config.glintColor,
    resolution,
  });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(playerCanvas, PLAYER_BOX.x, PLAYER_BOX.y, PLAYER_BOX.width, PLAYER_BOX.height);

  for (const [id, rect] of Object.entries(INVENTORY_SLOT_RECTS)) {
    drawItem(ctx, config.slots[id], rect.x, rect.y, font);
  }
  void size;
}

/* ------------------------------------------------------------------ */
/* Dispatch                                                            */
/* ------------------------------------------------------------------ */

export interface McUiRenderConfig {
  font: McTextFont;
  bossBar: BossBarConfig;
  chat: ChatConfig;
  sign: SignConfig;
  hotbar: HotbarConfig;
  serverList: ServerListConfig;
  deathScreen: DeathScreenConfig;
  inventory: InventoryConfig;
  customScreen: CustomScreenConfig;
}

export const MC_CANVAS_MIN = 8;
export const MC_CANVAS_MAX = 2048;

function customDimension(value: number | null, fallback: number): number {
  if (value === null || !Number.isFinite(value)) return fallback;
  return clamp(Math.round(value), MC_CANVAS_MIN, MC_CANVAS_MAX);
}

function applyCustomSize(base: CanvasSize, overrides: CanvasSizeOverrides): CanvasSize {
  return {
    width: customDimension(overrides.customWidth, base.width),
    height: customDimension(overrides.customHeight, base.height),
  };
}

export function getBaseCanvasSize(kind: McUiKind, configs: McUiRenderConfig): CanvasSize {
  switch (kind) {
    case 'bossBar':
      return bossBarSize(configs.bossBar, configs.font);
    case 'chat':
      return chatSize(configs.chat, configs.font);
    case 'sign':
      return signSize();
    case 'hotbar':
      return hotbarSize(configs.hotbar);
    case 'serverList':
      return serverListSize(configs.serverList);
    case 'deathScreen':
      return deathScreenSize();
    case 'inventory':
      return inventorySize();
    case 'customScreen':
      return customScreenSize();
  }
}

export function getCanvasSize(kind: McUiKind, configs: McUiRenderConfig): CanvasSize {
  return applyCustomSize(getBaseCanvasSize(kind, configs), configs[kind]);
}

export function drawMcUi(
  kind: McUiKind,
  ctx: CanvasRenderingContext2D,
  configs: McUiRenderConfig,
  resolution = 1,
): void {
  const size = getCanvasSize(kind, configs);
  const font = configs.font;
  ctx.save();
  ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, size.width, size.height);
  switch (kind) {
    case 'bossBar':
      drawBossBar(ctx, configs.bossBar, size, font);
      break;
    case 'chat':
      drawChat(ctx, configs.chat, size, font);
      break;
    case 'sign':
      drawSign(ctx, configs.sign, size, font);
      break;
    case 'hotbar':
      drawHotbar(ctx, configs.hotbar, size, font);
      break;
    case 'serverList':
      drawServerList(ctx, configs.serverList, size, font);
      break;
    case 'deathScreen':
      drawDeathScreen(ctx, configs.deathScreen, size, font);
      break;
    case 'inventory':
      drawInventory(ctx, configs.inventory, size, resolution, font);
      break;
    case 'customScreen':
      drawCustomScreen(ctx, configs.customScreen, size, font);
      break;
  }
  ctx.restore();
}
