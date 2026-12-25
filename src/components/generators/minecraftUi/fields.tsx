import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
  IconChevronRight,
  IconUpload,
} from './PixelIcon';
import { InfoTip } from './InfoTip';

export const groupLabel = 'text-[11px] font-medium text-muted-foreground';

export const chipClass = (active: boolean) =>
  cn(
    'chamfer inline-flex min-h-9 items-center justify-center border px-3 py-1.5 text-xs font-medium transition-colors lg:min-h-0 lg:px-2.5 lg:py-1',
    active
      ? 'border-primary bg-primary/15 text-foreground'
      : 'border-border bg-card text-muted-foreground hover:border-border hover:text-foreground',
  );

export const selectClass =
  'flex h-10 w-full chamfer border border-input bg-background px-3 py-2 text-base ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:h-9 lg:text-sm';

export function safeHex(color: string): string {
  const value = color.trim().replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  if (/^[0-9a-fA-F]{6}$/.test(full)) return `#${full.toLowerCase()}`;
  return '#ffffff';
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className={groupLabel}>{children}</div>;
}

export function PropertySection({
  title,
  info,
  infoLabel,
  action,
  defaultOpen = true,
  children,
}: {
  title: string;
  info?: ReactNode;
  infoLabel?: string;
  action?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-border last:border-b-0">
      <div className="flex h-10 items-center justify-between gap-2 bg-muted/20 pl-2 pr-2.5 lg:h-9">
        <div className="flex min-w-0 flex-1 items-center">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="flex min-w-0 items-center gap-1 self-stretch py-1.5 text-left text-xs font-semibold text-foreground/90 transition-colors hover:text-foreground"
          >
            <IconChevronRight
              className={cn(
                'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform',
                open && 'rotate-90',
              )}
            />
            <span className="truncate">{title}</span>
          </button>
          {info && (
            <InfoTip label={infoLabel ?? `About ${title.toLowerCase()}`}>{info}</InfoTip>
          )}
        </div>
        {action}
      </div>
      {open && <div className="space-y-3 px-3 py-3 lg:space-y-3 lg:py-3">{children}</div>}
    </section>
  );
}

const fieldLabelClass = 'text-xs font-medium text-muted-foreground';

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <div className="space-y-1.5">
      <Label className={fieldLabelClass}>{label}</Label>
      <Input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        className="h-10 bg-background/60 text-base md:text-base lg:h-9 lg:text-sm"
      />
    </div>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  rows = 2,
  maxLength,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
}) {
  return (
    <div className="space-y-1.5">
      {label && <Label className={fieldLabelClass}>{label}</Label>}
      <Textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={rows}
        maxLength={maxLength}
        className="min-h-0 resize-y bg-background/60 text-base md:text-base lg:text-sm"
      />
    </div>
  );
}

export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label className={fieldLabelClass}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} colour picker`}
          value={safeHex(value)}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-11 cursor-pointer border border-border bg-background p-0.5 lg:h-8 lg:w-9"
        />
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-[96px] bg-background/60 font-mono text-base md:text-base lg:h-8 lg:w-[88px] lg:text-xs"
          maxLength={7}
          spellCheck={false}
        />
      </div>
    </div>
  );
}

export function RangeField({
  label,
  info,
  infoLabel,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
}: {
  label: string;
  info?: ReactNode;
  infoLabel?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  const pct = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <Label className={fieldLabelClass}>{label}</Label>
          {info && <InfoTip label={infoLabel ?? `About ${label.toLowerCase()}`}>{info}</InfoTip>}
        </span>
        <span className="font-mono text-[11px] tabular-nums text-foreground/80">
          {format ? format(value) : value}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mc-range w-full"
        style={{ '--mc-range-fill': `${pct}%` } as CSSProperties}
      />
    </div>
  );
}

export function ToggleField({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3 py-1 lg:min-h-0 lg:py-0.5">
      <Label className="cursor-pointer text-xs font-medium text-foreground/85">{label}</Label>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        className="h-8 w-12 lg:h-6 lg:w-11"
      />
    </div>
  );
}

export function ImageUploadButton({
  label = 'Upload image',
  onFile,
  className,
}: {
  label?: string;
  onFile: (file: File) => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn('h-9 px-3 text-xs lg:h-8 lg:px-2.5', className)}
        onClick={() => inputRef.current?.click()}
      >
        <IconUpload className="mr-1.5 h-3.5 w-3.5" /> {label}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = '';
        }}
      />
    </>
  );
}
