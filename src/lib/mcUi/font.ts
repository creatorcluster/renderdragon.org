import { getAssetVersion, getImage, MC_UI_BASE } from './assets';
import { ACCENTED_ROWS, NONLATIN_EUROPEAN_ROWS } from './fontMaps';

export const MC_COLORS: Record<string, string> = {
  '0': '#000000',
  '1': '#0000AA',
  '2': '#00AA00',
  '3': '#00AAAA',
  '4': '#AA0000',
  '5': '#AA00AA',
  '6': '#FFAA00',
  '7': '#AAAAAA',
  '8': '#555555',
  '9': '#5555FF',
  a: '#55FF55',
  b: '#55FFFF',
  c: '#FF5555',
  d: '#FF55FF',
  e: '#FFFF55',
  f: '#FFFFFF',
};

export const MC_COLOR_LIST = Object.values(MC_COLORS);

type SheetKey = 'ascii' | 'accented' | 'nonlatin';

interface SheetDef {
  key: SheetKey;
  src: string;
  cellW: number;
  cellH: number;
  ascent: number;
  cols: number;
  rows: number;
}

/**
 * The three bitmap sheets referenced by Minecraft 26.3's
 * `font/include/default.json`. Cell sizes come from the sheet dimensions and
 * the provider metadata (`height`/`ascent`).
 */
const SHEETS: Record<SheetKey, SheetDef> = {
  ascii: {
    key: 'ascii',
    src: `${MC_UI_BASE}/font/ascii.png`,
    cellW: 8,
    cellH: 8,
    ascent: 7,
    cols: 16,
    rows: 16,
  },
  accented: {
    key: 'accented',
    src: `${MC_UI_BASE}/font/accented.png`,
    cellW: 9,
    cellH: 12,
    ascent: 10,
    cols: 16,
    rows: 75,
  },
  nonlatin: {
    key: 'nonlatin',
    src: `${MC_UI_BASE}/font/nonlatin_european.png`,
    cellW: 8,
    cellH: 8,
    ascent: 7,
    cols: 16,
    rows: 67,
  },
};

interface CellRef {
  sheet: SheetKey;
  col: number;
  row: number;
}

let charMap: Map<number, CellRef> | null = null;

function buildCharMap(): Map<number, CellRef> {
  const map = new Map<number, CellRef>();

  // Provider order in default.json is nonlatin, accented, ascii. Add in that
  // order without overwriting so the first provider keeps the glyph.
  const addRows = (sheet: SheetKey, rows: string[]) => {
    rows.forEach((row, r) => {
      for (let c = 0; c < 16; c++) {
        const ch = row[c];
        if (!ch) continue;
        const code = ch.codePointAt(0);
        if (code === undefined || code === 0) continue;
        if (!map.has(code)) map.set(code, { sheet, col: c, row: r });
      }
    });
  };

  addRows('nonlatin', NONLATIN_EUROPEAN_ROWS);
  addRows('accented', ACCENTED_ROWS);

  // ASCII occupies a fixed 16x16 grid at U+0020..U+007E.
  for (let code = 0x20; code <= 0x7e; code++) {
    map.set(code, {
      sheet: 'ascii',
      col: code % 16,
      row: Math.floor(code / 16),
    });
  }
  return map;
}

interface GlyphMetric {
  width: number;
  advance: number;
}

const metricCache = new Map<SheetKey, Map<number, GlyphMetric>>();
const tintedSheets = new Map<string, HTMLCanvasElement>();
let fontAssetVersion = -1;

function syncFontCaches() {
  const version = getAssetVersion();
  if (version === fontAssetVersion) return;
  fontAssetVersion = version;
  metricCache.clear();
  tintedSheets.clear();
}

function getMetrics(def: SheetDef, font: HTMLImageElement): Map<number, GlyphMetric> {
  const cached = metricCache.get(def.key);
  if (cached) return cached;

  const metrics = new Map<number, GlyphMetric>();
  const canvas = document.createElement('canvas');
  canvas.width = font.naturalWidth;
  canvas.height = font.naturalHeight;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) {
    metricCache.set(def.key, metrics);
    return metrics;
  }
  c.imageSmoothingEnabled = false;
  c.drawImage(font, 0, 0);
  const data = c.getImageData(0, 0, canvas.width, canvas.height).data;
  const { cellW, cellH, cols, rows } = def;
  // High-resolution packs ship the font sheets scaled up; scan the real pixel
  // cell and convert the glyph width back into logical GUI pixels.
  const scaleX = font.naturalWidth / (cellW * cols);
  const scaleY = font.naturalHeight / (cellH * rows);
  const cellPxW = Math.max(1, Math.round(cellW * scaleX));
  const cellPxH = Math.max(1, Math.round(cellH * scaleY));

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const gx = col * cellPxW;
      const gy = row * cellPxH;
      let rightmost = -1;
      for (let y = 0; y < cellPxH && gy + y < canvas.height; y++) {
        for (let x = cellPxW - 1; x >= 0; x--) {
          if (gx + x >= canvas.width) continue;
          const alpha = data[((gy + y) * canvas.width + (gx + x)) * 4 + 3];
          if (alpha > 0) {
            if (x > rightmost) rightmost = x;
            break;
          }
        }
      }
      // Compute from the row/col, but key metrics by the cell coordinates so
      // lookups can share the char map.
      const code = row * 16 + col;
      const width =
        rightmost < 0 ? 0 : Math.min(cellW, Math.round((rightmost + 1) / scaleX));
      metrics.set(code, { width, advance: width + 1 });
    }
  }
  metricCache.set(def.key, metrics);
  return metrics;
}

function hexToRgb(color: string): [number, number, number] {
  const trimmed = color.trim();
  const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  let hex = trimmed.replace('#', '');
  if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
  if (hex.length !== 6) return [255, 255, 255];
  const num = parseInt(hex, 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/** Minecraft's text shadow is (color & 0xFCFCFC) >> 2 (roughly 25% brightness). */
export function mcShadowColor(color: string): string {
  const [r, g, b] = hexToRgb(color);
  const darken = (channel: number) => Math.floor((channel & 0xfc) / 4);
  return `rgb(${darken(r)}, ${darken(g)}, ${darken(b)})`;
}

function normalizeColor(color: string): string {
  const rgb = hexToRgb(color);
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function getTintedSheet(def: SheetDef, font: HTMLImageElement, color: string): HTMLCanvasElement {
  const key = `${def.key}|${normalizeColor(color)}`;
  const cached = tintedSheets.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = font.naturalWidth;
  canvas.height = font.naturalHeight;
  const c = canvas.getContext('2d');
  if (c) {
    c.imageSmoothingEnabled = false;
    c.drawImage(font, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = key.slice(def.key.length + 1);
    c.fillRect(0, 0, canvas.width, canvas.height);
  }
  tintedSheets.set(key, canvas);
  return canvas;
}

interface ResolvedGlyph {
  def: SheetDef;
  col: number;
  row: number;
  width: number;
  advance: number;
}

function resolveGlyph(code: number): ResolvedGlyph | null {
  syncFontCaches();
  if (!charMap) charMap = buildCharMap();
  let cell = charMap.get(code);
  let resolvedCode = code;
  if (!cell) {
    cell = charMap.get(0x3f);
    resolvedCode = 0x3f;
  }
  if (!cell) return null;
  const def = SHEETS[cell.sheet];
  const font = getImage(def.src);
  if (!font) return null;
  const metrics = getMetrics(def, font);
  const cellIndex = cell.row * 16 + cell.col;
  const metric = metrics.get(cellIndex) ?? { width: 0, advance: 1 };
  const width = resolvedCode === 0x20 ? 0 : metric.width;
  const advance = resolvedCode === 0x20 ? 4 : metric.advance;
  return { def, col: cell.col, row: cell.row, width, advance };
}

interface StyledGlyph {
  glyph: ResolvedGlyph;
  x: number;
  color: string;
  bold: boolean;
  underline: boolean;
  strike: boolean;
}

function layout(text: string, baseColor: string) {
  const glyphs: StyledGlyph[] = [];
  let color = normalizeColor(baseColor);
  let bold = false;
  let underline = false;
  let strike = false;
  let x = 0;

  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '&' || ch === '§') {
      const next = chars[i + 1];
      if (next === '#') {
        const hex = chars.slice(i + 2, i + 8).join('');
        if (/^[0-9a-fA-F]{6}$/.test(hex)) {
          color = normalizeColor(`#${hex}`);
          i += 7;
          continue;
        }
      }
      if (next?.toLowerCase() === 'x') {
        // Minecraft's legacy hex sequence: §x§R§R§G§G§B§B
        let hex = '';
        let valid = true;
        for (let j = 0; j < 6; j++) {
          const marker = chars[i + 2 + j * 2];
          const digit = chars[i + 3 + j * 2];
          if ((marker !== '&' && marker !== '§') || !digit || !/^[0-9a-fA-F]$/.test(digit)) {
            valid = false;
            break;
          }
          hex += digit;
        }
        if (valid) {
          color = normalizeColor(`#${hex}`);
          i += 13;
          continue;
        }
      }
      if (next) {
        const code = next.toLowerCase();
        if (code in MC_COLORS) {
          color = normalizeColor(MC_COLORS[code]);
          i += 1;
          continue;
        }
        if (code === 'l') {
          bold = true;
          i += 1;
          continue;
        }
        if (code === 'n') {
          underline = true;
          i += 1;
          continue;
        }
        if (code === 'm') {
          strike = true;
          i += 1;
          continue;
        }
        if (code === 'o' || code === 'k') {
          i += 1;
          continue;
        }
        if (code === 'r') {
          color = normalizeColor(baseColor);
          bold = underline = strike = false;
          i += 1;
          continue;
        }
      }
    }

    let code = ch.codePointAt(0) ?? 0x3f;
    if (code < 0x20 || code === 0x7f) code = 0x3f;
    const glyph = resolveGlyph(code);
    if (!glyph) continue;
    glyphs.push({ glyph, x, color, bold, underline, strike });
    x += glyph.advance + (bold ? 1 : 0);
  }

  return { glyphs, width: x };
}

export interface McTextOptions {
  color?: string;
  shadow?: boolean;
  scale?: number;
  align?: 'left' | 'center' | 'right';
}

export function measureMcText(text: string, options: Pick<McTextOptions, 'scale'> = {}): number {
  const { width } = layout(text, '#FFFFFF');
  return width * (options.scale ?? 1);
}

/** Draws text using the actual Minecraft bitmap font sheets (`font/*.png`). */
export function drawMcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: McTextOptions = {},
): number {
  const scale = options.scale ?? 1;
  const { glyphs, width: baseWidth } = layout(text, options.color ?? '#FFFFFF');
  const width = baseWidth * scale;
  const shadow = options.shadow ?? true;

  let originX = x / scale;
  if (options.align === 'center') originX -= baseWidth / 2;
  else if (options.align === 'right') originX -= baseWidth;
  const originY = y / scale;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.scale(scale, scale);

  const drawPass = (isShadow: boolean) => {
    for (const item of glyphs) {
      const { glyph } = item;
      const { def, col, row } = glyph;
      const font = getImage(def.src);
      if (!font) continue;
      const sheet = getTintedSheet(def, font, isShadow ? mcShadowColor(item.color) : item.color);
      const scaleX = font.naturalWidth / (def.cellW * def.cols);
      const scaleY = font.naturalHeight / (def.cellH * def.rows);
      const srcW = def.cellW * scaleX;
      const srcH = def.cellH * scaleY;
      const transform = ctx.getTransform();
      const targetW = def.cellW * Math.abs(transform.a || 1);
      const targetH = def.cellH * Math.abs(transform.d || 1);
      ctx.imageSmoothingEnabled = srcW > targetW * 1.01 || srcH > targetH * 1.01;
      ctx.imageSmoothingQuality = 'high';
      const sx = col * srcW;
      const sy = row * srcH;
      // Align every sheet to the same 7px ascent baseline as ascii.png.
      const glyphTop = originY - (def.ascent - 7);
      const dx = Math.round(originX + item.x + (isShadow ? 1 : 0));
      const dy = Math.round(glyphTop + (isShadow ? 1 : 0));
      ctx.drawImage(sheet, sx, sy, srcW, srcH, dx, dy, def.cellW, def.cellH);
      if (item.bold) {
        ctx.drawImage(sheet, sx, sy, srcW, srcH, dx + 1, dy, def.cellW, def.cellH);
      }
    }
  };

  if (shadow) drawPass(true);
  drawPass(false);

  for (const item of glyphs) {
    const gx = originX + item.x;
    if (item.underline) {
      ctx.fillStyle = item.color;
      const lineWidth = item.glyph.advance - 1 + (item.bold ? 1 : 0);
      ctx.fillRect(Math.round(gx), Math.round(originY + 8), lineWidth, 1);
    }
    if (item.strike) {
      ctx.fillStyle = item.color;
      const lineWidth = item.glyph.advance - 1 + (item.bold ? 1 : 0);
      ctx.fillRect(Math.round(gx), Math.round(originY + 4), lineWidth, 1);
    }
  }

  ctx.restore();
  return width;
}
