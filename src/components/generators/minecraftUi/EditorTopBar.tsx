import type { ComponentType } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  IconAdjustments,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconBox,
  IconCheck,
  IconDownload,
  IconGridDots,
  IconMenu2,
  IconRefresh,
  IconRuler2,
} from './PixelIcon';
import type { CanvasSize } from '@/lib/mcUi/renderers';
import type { McUiKind } from '@/lib/mcUi/types';

export interface EditorSceneMeta {
  id: McUiKind;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const menuTriggerClass =
  'inline-flex h-7 items-center border border-transparent px-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground sm:px-2 sm:text-xs';
const toolIconButtonClass =
  'flex h-9 w-9 shrink-0 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35 lg:h-8 lg:w-8';
const menuItemClass =
  'flex min-h-10 items-center gap-2 px-2.5 text-xs lg:min-h-0 lg:px-2';

export interface EditorTopBarProps {
  scenes: EditorSceneMeta[];
  activeScene: EditorSceneMeta;
  activeSize: CanvasSize;
  canUndo: boolean;
  canRedo: boolean;
  exportScale: number;
  showRulers: boolean;
  showTransparencyGrid: boolean;
  advancedMode: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onResetAll: () => void;
  onResetScene: () => void;
  onExport: () => void;
  onSceneChange: (kind: McUiKind) => void;
  onToggleRulers: () => void;
  onToggleTransparencyGrid: () => void;
  onToggleAdvanced: () => void;
}

function EditorTopBar({
  scenes,
  activeScene,
  activeSize,
  canUndo,
  canRedo,
  exportScale,
  showRulers,
  showTransparencyGrid,
  advancedMode,
  onUndo,
  onRedo,
  onResetAll,
  onResetScene,
  onExport,
  onSceneChange,
  onToggleRulers,
  onToggleTransparencyGrid,
  onToggleAdvanced,
}: EditorTopBarProps) {
  const ActiveIcon = activeScene.icon;
  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border bg-card/95 px-1.5 sm:px-2 lg:h-11">
      <div className="flex shrink-0 items-center gap-1.5 pr-0.5 lg:pr-1">
        <span className="flex h-7 w-7 items-center justify-center border border-primary/30 bg-primary/15 text-primary lg:h-6 lg:w-6">
          <IconBox className="h-3.5 w-3.5" />
        </span>
        <span className="hidden text-xs font-semibold text-foreground sm:inline">Minecraft UI</span>
      </div>

      {/* Mobile overflow menu */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Editor menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center border border-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground lg:hidden"
          >
            <IconMenu2 className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <div className="px-2.5 py-1.5 text-[10px] font-semibold text-muted-foreground">File</div>
          <DropdownMenuItem onSelect={onExport} className={menuItemClass}>
            <IconDownload className="h-4 w-4" /> Download PNG
            <span className="ml-auto font-mono text-[10px] text-muted-foreground">{exportScale}×</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onResetScene} className={menuItemClass}>
            <IconRefresh className="h-4 w-4" /> Reset scene
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={onResetAll}
            className={cn(menuItemClass, 'text-destructive focus:text-destructive')}
          >
            <IconRefresh className="h-4 w-4" /> Reset all scenes
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <div className="px-2.5 py-1.5 text-[10px] font-semibold text-muted-foreground">View</div>
          <DropdownMenuItem onSelect={onToggleRulers} className={menuItemClass}>
            <IconRuler2 className="h-4 w-4" /> Show rulers
            <span className="ml-auto flex h-4 w-4 items-center justify-center">
              {showRulers && <IconCheck className="h-3.5 w-3.5" />}
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onToggleTransparencyGrid} className={menuItemClass}>
            <IconGridDots className="h-4 w-4" /> Show transparency grid
            <span className="ml-auto flex h-4 w-4 items-center justify-center">
              {showTransparencyGrid && <IconCheck className="h-3.5 w-3.5" />}
            </span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onToggleAdvanced} className={menuItemClass}>
            <IconAdjustments className="h-4 w-4" /> Advanced mode
            <span className="ml-auto flex h-4 w-4 items-center justify-center">
              {advancedMode && <IconCheck className="h-3.5 w-3.5" />}
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="hidden shrink-0 items-center lg:flex">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={menuTriggerClass}>
              File
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onSelect={onExport} className="text-xs">
              <IconDownload className="mr-2 h-3.5 w-3.5" /> Download PNG
              <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                {exportScale}×
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={onResetAll}
              className="text-xs text-destructive focus:text-destructive"
            >
              <IconRefresh className="mr-2 h-3.5 w-3.5" /> Reset all scenes
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={menuTriggerClass}>
              Edit
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={onUndo} disabled={!canUndo} className="text-xs">
              <IconArrowBackUp className="mr-2 h-3.5 w-3.5" /> Undo
              <span className="ml-auto font-mono text-[10px] text-muted-foreground">Ctrl Z</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onRedo} disabled={!canRedo} className="text-xs">
              <IconArrowForwardUp className="mr-2 h-3.5 w-3.5" /> Redo
              <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                Ctrl Shift Z
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onResetScene} className="text-xs">
              <IconRefresh className="mr-2 h-3.5 w-3.5" /> Reset scene
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={menuTriggerClass}>
              View
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={onToggleRulers} className="text-xs">
              <IconRuler2 className="mr-2 h-3.5 w-3.5" /> Show rulers
              <span className="ml-auto flex h-4 w-4 items-center justify-center">
                {showRulers && <IconCheck className="h-3.5 w-3.5" />}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onToggleTransparencyGrid} className="text-xs">
              <IconGridDots className="mr-2 h-3.5 w-3.5" /> Show transparency grid
              <span className="ml-auto flex h-4 w-4 items-center justify-center">
                {showTransparencyGrid && <IconCheck className="h-3.5 w-3.5" />}
              </span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={menuTriggerClass}>
              Scene
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {scenes.map((entry) => {
              const Icon = entry.icon;
              return (
                <DropdownMenuItem
                  key={entry.id}
                  onSelect={() => onSceneChange(entry.id)}
                  className={cn(
                    'text-xs',
                    activeScene.id === entry.id && 'bg-primary/10 text-foreground',
                  )}
                >
                  <Icon className="mr-2 h-3.5 w-3.5" />
                  {entry.label}
                  {activeScene.id === entry.id && <IconCheck className="ml-auto h-3.5 w-3.5" />}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mx-auto hidden min-w-0 items-center gap-2 px-2 xl:flex">
        <span className="flex min-w-0 items-center gap-1.5 border border-border bg-background/50 px-2 py-1">
          <ActiveIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate text-[11px] font-medium text-foreground">
            {activeScene.label}
          </span>
          <span className="font-mono text-[10px] text-muted-foreground">
            {activeSize.width} × {activeSize.height}
          </span>
        </span>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          title={advancedMode ? 'Switch to normal interface' : 'Open the advanced editor'}
          aria-label="Advanced mode"
          aria-pressed={advancedMode}
          onClick={onToggleAdvanced}
          className={cn(
            'inline-flex h-9 shrink-0 items-center gap-1.5 border border-transparent px-2 text-xs font-medium transition-colors hover:bg-accent hover:text-foreground lg:h-8',
            advancedMode
              ? 'border-primary/40 bg-primary/15 text-primary'
              : 'text-muted-foreground',
          )}
        >
          <IconAdjustments className="h-4 w-4" />
          <span className="hidden lg:inline">Advanced</span>
        </button>
        <button
          type="button"
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          disabled={!canUndo}
          onClick={onUndo}
          className={toolIconButtonClass}
        >
          <IconArrowBackUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
          disabled={!canRedo}
          onClick={onRedo}
          className={toolIconButtonClass}
        >
          <IconArrowForwardUp className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Reset all scenes"
          aria-label="Reset all scenes"
          onClick={onResetAll}
          className={cn(toolIconButtonClass, 'hidden sm:flex')}
        >
          <IconRefresh className="h-4 w-4" />
        </button>
        <div className="mx-1 hidden h-5 w-px bg-border sm:block" />
        <Button
          type="button"
          size="sm"
          className="h-9 px-2.5 text-xs lg:h-8"
          onClick={onExport}
        >
          <IconDownload className="mr-1.5 h-3.5 w-3.5" />
          <span className="sm:hidden">Export</span>
          <span className="hidden sm:inline">Export PNG</span>
          <span className="ml-1.5 border border-primary-foreground/25 px-1 font-mono text-[10px] leading-4">
            {exportScale}×
          </span>
        </Button>
      </div>
    </div>
  );
}

export default EditorTopBar;
