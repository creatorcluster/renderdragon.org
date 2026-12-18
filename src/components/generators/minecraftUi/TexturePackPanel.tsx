import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { IconPackage, IconUpload, IconX } from '@tabler/icons-react';
import type { TexturePackSummary } from '@/lib/mcUi/texturePack';
import { SectionLabel } from './fields';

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
    <section className="space-y-3 border border-border bg-background/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <SectionLabel>Texture pack</SectionLabel>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <IconPackage className="h-3.5 w-3.5" />
          {summary ? 'Active' : 'Default 26.3'}
        </span>
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Upload a Java Edition texture pack <code className="text-foreground">.zip</code>. Only
        textures in the pack change, and block icons re-render from its textures.
      </p>

      <div className="flex flex-wrap items-center gap-2">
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
            disabled={busy}
            className="text-destructive"
            onClick={onClear}
          >
            <IconX className="mr-1.5 h-3.5 w-3.5" /> Remove
          </Button>
        )}
      </div>

      {error && <p className="text-xs leading-relaxed text-destructive">{error}</p>}

      {summary && (
        <div className="space-y-2 border border-border bg-card/60 p-2.5">
          <p className="truncate font-mono text-xs text-foreground" title={summary.name}>
            {summary.name}
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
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
            <details className="text-[11px] text-muted-foreground">
              <summary className="cursor-pointer select-none hover:text-foreground">
                Included textures ({summary.changed.length})
              </summary>
              <div className="mt-2 max-h-28 space-y-0.5 overflow-y-auto border border-border bg-background/50 p-1.5 font-mono text-[10px] leading-relaxed">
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
