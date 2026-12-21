import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import {
  IconCheck,
  IconPackage,
  IconUpload,
  IconX,
} from './PixelIcon';
import { cn } from '@/lib/utils';
import type { TexturePackSummary } from '@/lib/mcUi/texturePack';
import { InfoTip } from './InfoTip';

export function TexturePackPanel({
  summary,
  error,
  busy,
  onApply,
  onClear,
}: {
  summary: TexturePackSummary | null;
  error: string | null;
  busy: boolean;
  onApply: (file: File) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <section className="space-y-2.5 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          <IconPackage className="h-3.5 w-3.5 text-muted-foreground" />
          Texture pack
          <InfoTip label="About texture packs">
            Upload a Java texture pack <code className="font-mono text-foreground">.zip</code>. Only
            textures included in the pack change.
          </InfoTip>
        </span>
        <span
          className={cn(
            'flex items-center gap-1 text-[10px] font-medium',
            summary ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          {summary && <IconCheck className="h-3 w-3" />}
          {summary ? 'Active' : 'Default 26.3'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <input
          ref={inputRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onApply(file);
            event.target.value = '';
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 px-3 text-xs lg:h-8 lg:px-2.5"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <IconUpload className="mr-1.5 h-3.5 w-3.5" />
          {busy ? 'Reading pack…' : summary ? 'Replace pack' : 'Upload pack'}
        </Button>
        {summary && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 px-2.5 text-xs text-destructive lg:h-8 lg:px-2"
            disabled={busy}
            onClick={onClear}
          >
            <IconX className="mr-1 h-3.5 w-3.5" /> Remove
          </Button>
        )}
      </div>

      {error && <p className="text-[11px] leading-relaxed text-destructive">{error}</p>}

      {summary && (
        <div className="space-y-2 border border-border bg-background/50 p-2">
          <p className="truncate font-mono text-[11px] text-foreground" title={summary.name}>
            {summary.name}
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
            <span>
              UI textures: <span className="font-mono text-foreground">{summary.uiCount}</span>
            </span>
            <span>
              Block textures: <span className="font-mono text-foreground">{summary.blockTextureCount}</span>
            </span>
            <span>
              Item icons: <span className="font-mono text-foreground">{summary.flatIconCount}</span>
            </span>
            <span>
              Cube icons: <span className="font-mono text-foreground">{summary.cubeIconCount}</span>
            </span>
          </div>
          {summary.changed.length > 0 && (
            <details className="text-[10px] text-muted-foreground">
              <summary className="cursor-pointer select-none hover:text-foreground">
                Textures in this pack ({summary.changed.length})
              </summary>
              <div className="mt-1.5 max-h-24 space-y-0.5 overflow-y-auto border border-border bg-background/60 p-1.5 font-mono text-[10px] leading-relaxed">
                {summary.changed.map((key) => (
                  <div key={key} className="truncate" title={key}>
                    {key}.png
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
