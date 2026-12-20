import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconFocusCentered,
  IconGridDots,
  IconMinus,
  IconPlus,
  IconRuler2,
} from './PixelIcon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { INVENTORY_SLOT_RECTS } from '@/lib/mcUi/assets';
import { PLAYER_BOX } from '@/lib/mcUi/playerRenderer';
import {
  drawMcUi,
  hotbarSlotAt,
  hotbarSlotRect,
  inventorySlotAt,
  type CanvasRect,
  type CanvasSize,
} from '@/lib/mcUi/renderers';
import type { McUiConfigs, McUiKind } from '@/lib/mcUi/types';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 8;
const RULER_SIZE = 20;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const CHECKER_STYLE: CSSProperties = {
  backgroundColor: '#1e2027',
  backgroundImage:
    'linear-gradient(45deg,#2b2e39 25%,transparent 25%),linear-gradient(-45deg,#2b2e39 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#2b2e39 75%),linear-gradient(-45deg,transparent 75%,#2b2e39 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0,0 8px,8px -8px,-8px 0',
};

const SOLID_BG_STYLE: CSSProperties = {
  backgroundColor: '#14151b',
};

const RULER_BG = '#101117';
const RULER_TICK = 'hsl(var(--border))';
const RULER_TEXT = 'hsl(var(--muted-foreground))';

function niceMajorStep(zoom: number): number {
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
  for (const step of steps) {
    if (step * zoom >= 68) return step;
  }
  return 10000;
}

function formatRulerValue(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function RulerTicks({
  orientation,
  length,
  origin,
  zoom,
}: {
  orientation: 'horizontal' | 'vertical';
  length: number;
  origin: number;
  zoom: number;
}) {
  const major = niceMajorStep(zoom);
  const minor = major / 5;
  const startIndex = Math.floor((0 - origin) / zoom / minor);
  const endIndex = Math.ceil((length - origin) / zoom / minor);
  const ticks: { pos: number; isMajor: boolean; value: number; index: number }[] = [];
  const maxTicks = 400;
  if (endIndex - startIndex <= maxTicks) {
    for (let i = startIndex; i <= endIndex; i += 1) {
      const value = i * minor;
      const pos = origin + value * zoom + 0.5;
      if (pos < 0 || pos > length) continue;
      ticks.push({ pos, isMajor: i % 5 === 0, value, index: i });
    }
  }

  const width = orientation === 'horizontal' ? Math.max(1, length) : RULER_SIZE;
  const height = orientation === 'vertical' ? Math.max(1, length) : RULER_SIZE;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="block overflow-hidden"
      style={{ backgroundColor: RULER_BG }}
      aria-hidden="true"
    >
      {ticks.map(({ pos, isMajor, value, index }) => {
        if (orientation === 'horizontal') {
          const nearRight = pos > length - 26;
          return (
            <g key={index}>
              <line
                x1={pos}
                y1={isMajor ? 8 : 14}
                x2={pos}
                y2={RULER_SIZE}
                stroke={RULER_TICK}
                strokeWidth={1}
              />
              {isMajor && (
                <text
                  x={nearRight ? pos - 3 : pos + 3}
                  y={10}
                  textAnchor={nearRight ? 'end' : 'start'}
                  fontSize={9}
                  fill={RULER_TEXT}
                  className="font-mono"
                >
                  {formatRulerValue(value)}
                </text>
              )}
            </g>
          );
        }
        return (
          <g key={index}>
            <line
              x1={isMajor ? 10 : 14}
              y1={pos}
              x2={RULER_SIZE}
              y2={pos}
              stroke={RULER_TICK}
              strokeWidth={1}
            />
            {isMajor && (
              <text x={1.5} y={pos + 3} fontSize={8.5} fill={RULER_TEXT} className="font-mono">
                {formatRulerValue(value)}
              </text>
            )}
          </g>
        );
      })}
      {orientation === 'horizontal' ? (
        <line x1={0} y1={height - 0.5} x2={width} y2={height - 0.5} stroke={RULER_TICK} />
      ) : (
        <line x1={width - 0.5} y1={0} x2={width - 0.5} y2={height} stroke={RULER_TICK} />
      )}
    </svg>
  );
}

export interface CanvasWorkspaceProps {
  scene: McUiKind;
  sceneLabel: string;
  configs: McUiConfigs;
  size: CanvasSize;
  assetTick: number;
  assetVersion: number;
  showRulers: boolean;
  showTransparencyGrid: boolean;
  hotbarEditSlot: number;
  inventoryEditSlot: string;
  onSelectHotbarSlot: (slot: number) => void;
  onSelectInventorySlot: (slot: string) => void;
  onAnchorChange: (x: number, y: number) => void;
  onToggleRulers: () => void;
  onToggleTransparencyGrid: () => void;
}

interface PanGesture {
  pointerId: number;
  startX: number;
  startY: number;
  panX: number;
  panY: number;
}

function CanvasWorkspace({
  scene,
  sceneLabel,
  configs,
  size,
  assetTick,
  assetVersion,
  showRulers,
  showTransparencyGrid,
  hotbarEditSlot,
  inventoryEditSlot,
  onSelectHotbarSlot,
  onSelectInventorySlot,
  onAnchorChange,
  onToggleRulers,
  onToggleTransparencyGrid,
}: CanvasWorkspaceProps) {
  const viewportElRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportSizeRef = useRef({ width: 0, height: 0 });
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(3);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef(pan);
  panRef.current = pan;

  const [fitMode, setFitMode] = useState(true);
  const [fitNonce, setFitNonce] = useState(0);
  const [panning, setPanning] = useState(false);
  const panGestureRef = useRef<PanGesture | null>(null);
  const suppressClickRef = useRef(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const hoveredRef = useRef(false);
  const [draggingAnchor, setDraggingAnchor] = useState(false);
  const activeTouchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const touchPanRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    docX: number;
    docY: number;
  } | null>(null);
  const lastTouchTimeRef = useRef(0);

  /* Measure the canvas viewport. */
  useEffect(() => {
    const el = viewportElRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const next = { width: Math.round(rect.width), height: Math.round(rect.height) };
      viewportSizeRef.current = next;
      setViewportSize((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /* Start every scene with a fresh fit-to-screen view. */
  useEffect(() => {
    panRef.current = { x: 0, y: 0 };
    setPan({ x: 0, y: 0 });
    setFitMode(true);
    setFitNonce((value) => value + 1);
    activeTouchPointersRef.current.clear();
    touchPanRef.current = null;
    pinchRef.current = null;
    setPanning(false);
  }, [scene]);

  /* Fit mode recomputes when the scene, viewport, font or custom canvas size changes. */
  const fitResetKey = `${configs.font}|${configs[scene].customWidth ?? ''}x${configs[scene].customHeight ?? ''}`;
  useEffect(() => {
    if (!fitMode) return;
    const { width: vw, height: vh } = viewportSize;
    if (!vw || !vh) return;
    const padding = vw < 420 ? 18 : vw < 720 ? 44 : 64;
    const doc = sizeRef.current;
    const next = clamp(
      Math.min((vw - padding * 2) / doc.width, (vh - padding * 2) / doc.height),
      MIN_ZOOM,
      MAX_ZOOM,
    );
    zoomRef.current = next;
    panRef.current = { x: 0, y: 0 };
    setZoom(next);
    setPan({ x: 0, y: 0 });
  }, [viewportSize, fitMode, fitNonce, fitResetKey]);

  const applyZoom = useCallback((nextZoom: number, anchor: { x: number; y: number }) => {
    const viewport = viewportSizeRef.current;
    if (!viewport.width || !viewport.height) return;
    const oldZoom = zoomRef.current;
    const clamped = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(clamped - oldZoom) < 0.0005) return;
    const oldPan = panRef.current;
    const doc = sizeRef.current;
    const artLeft = viewport.width / 2 + oldPan.x - (doc.width * oldZoom) / 2;
    const artTop = viewport.height / 2 + oldPan.y - (doc.height * oldZoom) / 2;
    const docX = (anchor.x - artLeft) / oldZoom;
    const docY = (anchor.y - artTop) / oldZoom;
    const newLeft = anchor.x - docX * clamped;
    const newTop = anchor.y - docY * clamped;
    const nextPan = {
      x: newLeft - viewport.width / 2 + (doc.width * clamped) / 2,
      y: newTop - viewport.height / 2 + (doc.height * clamped) / 2,
    };
    zoomRef.current = clamped;
    panRef.current = nextPan;
    setFitMode(false);
    setZoom(clamped);
    setPan(nextPan);
  }, []);

  const zoomByFactor = useCallback(
    (factor: number) => {
      const viewport = viewportSizeRef.current;
      applyZoom(zoomRef.current * factor, { x: viewport.width / 2, y: viewport.height / 2 });
    },
    [applyZoom],
  );

  const setZoomPreset = useCallback(
    (percent: number) => {
      const viewport = viewportSizeRef.current;
      applyZoom(percent / 100, { x: viewport.width / 2, y: viewport.height / 2 });
    },
    [applyZoom],
  );

  const fitToScreen = useCallback(() => {
    panRef.current = { x: 0, y: 0 };
    setPan({ x: 0, y: 0 });
    setFitMode(true);
    setFitNonce((value) => value + 1);
  }, []);

  /* Native wheel handling so ctrl/cmd + wheel can zoom without scrolling the page. */
  useEffect(() => {
    const el = viewportElRef.current;
    if (!el) return;
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const rect = el.getBoundingClientRect();
        const factor = Math.exp(-event.deltaY * 0.0018);
        applyZoom(zoomRef.current * factor, {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        });
        return;
      }
      if (event.deltaX !== 0 || event.deltaY !== 0) {
        event.preventDefault();
        const next = {
          x: panRef.current.x - event.deltaX,
          y: panRef.current.y - event.deltaY,
        };
        panRef.current = next;
        setFitMode(false);
        setPan(next);
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [applyZoom]);

  /* Hold space to pan, like a full desktop editor. */
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      Boolean(
        target.closest(
          'input, textarea, select, [contenteditable="true"], button, a, [role="menuitem"]',
        ),
      );
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return;
      if (!hoveredRef.current || isTypingTarget(event.target)) return;
      event.preventDefault();
      setSpaceDown(true);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceDown(false);
    };
    const handleBlur = () => setSpaceDown(false);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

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

  const selectSlotAtPoint = (clientX: number, clientY: number) => {
    if (scene !== 'hotbar' && scene !== 'inventory') return;
    const point = logicalPoint(clientX, clientY);
    if (!point) return;
    if (scene === 'hotbar') {
      const slot = hotbarSlotAt(configs.hotbar, point.x, point.y);
      if (slot !== null) onSelectHotbarSlot(slot);
    } else {
      const slot = inventorySlotAt(point.x, point.y);
      if (slot) onSelectInventorySlot(slot);
    }
  };

  const handleCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    /* Touch taps are handled on pointer up so panning can start anywhere on the canvas. */
    if (performance.now() - lastTouchTimeRef.current < 500) return;
    selectSlotAtPoint(event.clientX, event.clientY);
  };

  const updateAnchorFromPointer = (clientX: number, clientY: number) => {
    const point = logicalPoint(clientX, clientY);
    if (!point) return;
    const anchorX =
      Math.round(clamp(point.x, PLAYER_BOX.x, PLAYER_BOX.x + PLAYER_BOX.width) * 2) / 2;
    const anchorY =
      Math.round(clamp(point.y, PLAYER_BOX.y, PLAYER_BOX.y + PLAYER_BOX.height) * 2) / 2;
    onAnchorChange(anchorX, anchorY);
  };

  const startPinch = (viewport: HTMLDivElement) => {
    const points = [...activeTouchPointersRef.current.values()];
    if (points.length < 2) return;
    const [a, b] = points;
    const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const rect = viewport.getBoundingClientRect();
    const localMid = { x: mid.x - rect.left, y: mid.y - rect.top };
    const zoom = zoomRef.current;
    const doc = sizeRef.current;
    const pan = panRef.current;
    const artLeft = rect.width / 2 + pan.x - (doc.width * zoom) / 2;
    const artTop = rect.height / 2 + pan.y - (doc.height * zoom) / 2;
    pinchRef.current = {
      startDist: dist,
      startZoom: zoom,
      docX: (localMid.x - artLeft) / zoom,
      docY: (localMid.y - artTop) / zoom,
    };
    touchPanRef.current = null;
    suppressClickRef.current = true;
    setFitMode(false);
    setPanning(true);
  };

  const handleTouchPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const viewport = viewportElRef.current;
    if (!viewport) return;
    event.preventDefault();
    viewport.setPointerCapture(event.pointerId);
    activeTouchPointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    if (activeTouchPointersRef.current.size === 1) {
      pinchRef.current = null;
      touchPanRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        moved: false,
      };
    } else if (activeTouchPointersRef.current.size === 2) {
      startPinch(viewport);
    }
  };

  const handleTouchPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!activeTouchPointersRef.current.has(event.pointerId)) return;
    activeTouchPointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    const viewport = viewportElRef.current;
    if (!viewport) return;

    if (pinchRef.current && activeTouchPointersRef.current.size >= 2) {
      const points = [...activeTouchPointersRef.current.values()];
      const [a, b] = points;
      const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const rect = viewport.getBoundingClientRect();
      const localMid = { x: mid.x - rect.left, y: mid.y - rect.top };
      const pinch = pinchRef.current;
      const nextZoom = clamp(
        pinch.startZoom * (dist / pinch.startDist),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      const doc = sizeRef.current;
      const artLeft = localMid.x - pinch.docX * nextZoom;
      const artTop = localMid.y - pinch.docY * nextZoom;
      const nextPan = {
        x: artLeft - rect.width / 2 + (doc.width * nextZoom) / 2,
        y: artTop - rect.height / 2 + (doc.height * nextZoom) / 2,
      };
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
      return;
    }

    const gesture = touchPanRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      gesture.moved = true;
      suppressClickRef.current = true;
      setFitMode(false);
      setPanning(true);
    }
    const next = { x: gesture.startPanX + dx, y: gesture.startPanY + dy };
    panRef.current = next;
    setPan(next);
  };

  const handleTouchPointerEnd = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const viewport = viewportElRef.current;
    activeTouchPointersRef.current.delete(event.pointerId);
    if (viewport?.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
    lastTouchTimeRef.current = performance.now();

    if (pinchRef.current) {
      if (activeTouchPointersRef.current.size < 2) {
        pinchRef.current = null;
        const remaining = [...activeTouchPointersRef.current.entries()];
        if (remaining.length === 0) {
          setPanning(false);
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 0);
        } else {
          const [pointerId, point] = remaining[0];
          touchPanRef.current = {
            pointerId,
            startX: point.x,
            startY: point.y,
            startPanX: panRef.current.x,
            startPanY: panRef.current.y,
            moved: true,
          };
        }
      }
      return;
    }

    const gesture = touchPanRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    touchPanRef.current = null;
    if (!cancelled && !gesture.moved) {
      selectSlotAtPoint(event.clientX, event.clientY);
    }
    if (activeTouchPointersRef.current.size === 0) {
      setPanning(false);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
  };

  const handleViewportPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      handleTouchPointerDown(event);
      return;
    }
    const viewport = viewportElRef.current;
    if (!viewport) return;
    const onBackground = event.target === viewport;
    const shouldPan = event.button === 1 || (event.button === 0 && (spaceDown || onBackground));
    if (!shouldPan) return;
    event.preventDefault();
    viewport.setPointerCapture(event.pointerId);
    panGestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
    };
    suppressClickRef.current = true;
    setFitMode(false);
    setPanning(true);
  };

  const handleViewportPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      handleTouchPointerMove(event);
      return;
    }
    const gesture = panGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const next = {
      x: gesture.panX + (event.clientX - gesture.startX),
      y: gesture.panY + (event.clientY - gesture.startY),
    };
    panRef.current = next;
    setPan(next);
  };

  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') {
      handleTouchPointerEnd(event, event.type === 'pointercancel');
      return;
    }
    const gesture = panGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const viewport = viewportElRef.current;
    if (viewport?.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
    panGestureRef.current = null;
    setPanning(false);
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  };

  /* Draw the Minecraft scene into the preview canvas at a crisp backing resolution. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const resolution = clamp(Math.ceil(zoom * dpr), 1, 12);
    const targetW = Math.round(size.width * resolution);
    const targetH = Math.round(size.height * resolution);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawMcUi(scene, ctx, configs, resolution);
  }, [scene, configs, size.width, size.height, assetTick, assetVersion, zoom]);

  const artboardLeft = viewportSize.width / 2 + pan.x - (size.width * zoom) / 2;
  const artboardTop = viewportSize.height / 2 + pan.y - (size.height * zoom) / 2;

  const selectedRect = useMemo<CanvasRect | null>(() => {
    if (scene === 'hotbar') return hotbarSlotRect(configs.hotbar, hotbarEditSlot);
    if (scene === 'inventory') {
      const rect = INVENTORY_SLOT_RECTS[inventoryEditSlot];
      if (rect) return { x: rect.x, y: rect.y, width: 16, height: 16 };
    }
    return null;
  }, [scene, configs.hotbar, hotbarEditSlot, inventoryEditSlot]);

  const anchorPercentX = (configs.inventory.anchorX / size.width) * 100;
  const anchorPercentY = (configs.inventory.anchorY / size.height) * 100;
  const zoomPercent = Math.round(zoom * 100);
  const toolButtonClass = (active: boolean) =>
    cn(
      'flex h-9 w-9 items-center justify-center border transition-colors lg:h-7 lg:w-7',
      active
        ? 'border-primary/40 bg-primary/15 text-primary'
        : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
    );

  const viewport = (
    <div
      ref={viewportElRef}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      onMouseEnter={() => {
        hoveredRef.current = true;
      }}
      onMouseLeave={() => {
        hoveredRef.current = false;
      }}
      className={cn(
        'relative min-h-0 min-w-0 flex-1 touch-none select-none overflow-hidden',
        panning ? 'cursor-grabbing' : spaceDown ? 'cursor-grab' : 'cursor-default',
      )}
      style={{
        backgroundColor: '#0d0e13',
        backgroundImage:
          'radial-gradient(hsl(var(--foreground) / 0.055) 1px, transparent 1px)',
        backgroundSize: '18px 18px',
      }}
    >
      <div
        className={cn(
          'absolute left-1/2 top-1/2 border border-white/15 shadow-[0_18px_50px_rgba(0,0,0,0.55),0_0_0_1px_rgba(0,0,0,0.65)]',
          (scene === 'hotbar' || scene === 'inventory') && !spaceDown && 'cursor-pointer',
        )}
        style={{
          width: size.width * zoom,
          height: size.height * zoom,
          transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px)`,
          ...(showTransparencyGrid ? CHECKER_STYLE : SOLID_BG_STYLE),
        }}
      >
        <div className="pointer-events-none absolute bottom-full left-0 mb-1.5 hidden w-max items-center gap-2 sm:flex">
          <span className="font-mono text-[10px] leading-none text-muted-foreground">
            {sceneLabel} · {size.width} × {size.height} px
          </span>
        </div>
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          draggable={false}
          className="block h-full w-full [image-rendering:pixelated]"
        />
        {selectedRect && (
          <div
            className="pointer-events-none absolute z-10 border border-primary shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
            style={{
              left: `${(selectedRect.x / size.width) * 100}%`,
              top: `${(selectedRect.y / size.height) * 100}%`,
              width: `${(selectedRect.width / size.width) * 100}%`,
              height: `${(selectedRect.height / size.height) * 100}%`,
            }}
          >
            <span className="absolute -left-px -top-px h-1.5 w-1.5 bg-primary" />
            <span className="absolute -right-px -top-px h-1.5 w-1.5 bg-primary" />
            <span className="absolute -bottom-px -left-px h-1.5 w-1.5 bg-primary" />
            <span className="absolute -bottom-px -right-px h-1.5 w-1.5 bg-primary" />
          </div>
        )}
        {scene === 'inventory' && (
          <button
            type="button"
            aria-label="Player look anchor, drag to move"
            title="Player look anchor. Drag to move."
            onPointerDown={(event) => {
              if (spaceDown) return;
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
              'mc-anchor-handle absolute z-20 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center border bg-background/80 transition-colors touch-none lg:h-5 lg:w-5',
              draggingAnchor
                ? 'cursor-grabbing border-primary bg-primary/30'
                : 'cursor-grab border-primary/80 hover:bg-primary/25',
            )}
            style={{ left: `${anchorPercentX}%`, top: `${anchorPercentY}%` }}
          >
            <span className="pointer-events-none block h-1.5 w-1.5 bg-primary" />
            <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-primary/60" />
            <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-primary/60" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#0d0e13]">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border bg-card/80 px-2 lg:h-9">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title={showRulers ? 'Hide rulers' : 'Show rulers'}
            aria-label="Toggle rulers"
            aria-pressed={showRulers}
            onClick={onToggleRulers}
            className={toolButtonClass(showRulers)}
          >
            <IconRuler2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title={showTransparencyGrid ? 'Hide transparency grid' : 'Show transparency grid'}
            aria-label="Toggle transparency grid"
            aria-pressed={showTransparencyGrid}
            onClick={onToggleTransparencyGrid}
            className={toolButtonClass(showTransparencyGrid)}
          >
            <IconGridDots className="h-4 w-4" />
          </button>
          <span className="ml-2 hidden font-mono text-[10px] text-muted-foreground sm:inline">
            {size.width} × {size.height} px
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="Zoom out"
            aria-label="Zoom out"
            onClick={() => zoomByFactor(1 / 1.25)}
            className={toolButtonClass(false)}
          >
            <IconMinus className="h-4 w-4" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                title="Zoom level"
                aria-label={`Zoom level ${zoomPercent}%`}
                className="flex h-9 min-w-[68px] items-center justify-center gap-1 border border-transparent px-2 font-mono text-[11px] text-foreground/90 transition-colors hover:border-border hover:bg-accent lg:h-7 lg:min-w-[64px] lg:px-1.5"
              >
                {zoomPercent}%
                <IconChevronDown className="h-3 w-3 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {[50, 100, 200, 400].map((percent) => (
                <DropdownMenuItem
                  key={percent}
                  onSelect={() => setZoomPreset(percent)}
                  className="justify-between font-mono text-xs lg:min-h-0"
                >
                  {percent}%
                  {zoomPercent === percent && <IconCheck className="h-3.5 w-3.5" />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={fitToScreen} className="justify-between text-xs lg:min-h-0">
                Fit to screen
                <span className="hidden font-mono text-[10px] text-muted-foreground sm:inline">
                  Space + drag
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            title="Zoom in"
            aria-label="Zoom in"
            onClick={() => zoomByFactor(1.25)}
            className={toolButtonClass(false)}
          >
            <IconPlus className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Fit to screen"
            aria-label="Fit to screen"
            onClick={fitToScreen}
            className={toolButtonClass(false)}
          >
            <IconFocusCentered className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        className="grid min-h-0 flex-1"
        style={{
          gridTemplateColumns: `${showRulers ? RULER_SIZE : 0}px minmax(0, 1fr)`,
          gridTemplateRows: `${showRulers ? RULER_SIZE : 0}px minmax(0, 1fr)`,
        }}
      >
        <div
          className={cn(
            'flex items-center justify-center overflow-hidden font-mono text-[8px] text-muted-foreground',
            showRulers && 'border-b border-r border-border',
          )}
          style={{
            backgroundColor: RULER_BG,
            width: showRulers ? RULER_SIZE : 0,
            height: showRulers ? RULER_SIZE : 0,
          }}
          aria-hidden="true"
        >
          {showRulers ? 'px' : null}
        </div>
        <div className={cn('min-w-0 overflow-hidden', showRulers && 'border-b border-border')}>
          {showRulers && (
            <RulerTicks
              orientation="horizontal"
              length={viewportSize.width}
              origin={artboardLeft}
              zoom={zoom}
            />
          )}
        </div>
        <div className={cn('min-h-0 overflow-hidden', showRulers && 'border-r border-border')}>
          {showRulers && (
            <RulerTicks
              orientation="vertical"
              length={viewportSize.height}
              origin={artboardTop}
              zoom={zoom}
            />
          )}
        </div>
        {viewport}
      </div>
    </div>
  );
}

export default CanvasWorkspace;
