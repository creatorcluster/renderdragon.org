import { useEffect, useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { POPULAR_ITEM_IDS } from '@/lib/mcUi/defaults';
import type { McItemSlot } from '@/lib/mcUi/types';
import {
  IconTrash,
} from './PixelIcon';
import { chipClass, SectionLabel } from './fields';
import { AssetImg } from './AssetImg';
import { InfoTip } from './InfoTip';

export interface McItemEntry {
  id: string;
  name: string;
  path: string;
  category?: 'block' | 'item';
}

let itemCache: McItemEntry[] | null = null;
let itemPromise: Promise<McItemEntry[]> | null = null;

function fetchItems(): Promise<McItemEntry[]> {
  if (itemCache) return Promise.resolve(itemCache);
  if (!itemPromise) {
    itemPromise = fetch('/mc-ui/items.json')
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<McItemEntry[]>;
      })
      .then((items) => {
        itemCache = items;
        return items;
      })
      .catch((error) => {
        itemPromise = null;
        throw error;
      });
  }
  return itemPromise;
}

export function useMcItems() {
  const [items, setItems] = useState<McItemEntry[]>(itemCache ?? []);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (itemCache) return;
    let cancelled = false;
    fetchItems()
      .then((loaded) => {
        if (!cancelled) setItems(loaded);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the item list.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { items, error };
}

const POPULAR_INDEX = new Map(POPULAR_ITEM_IDS.map((id, index) => [id, index]));
const MAX_RESULTS = 120;

function ItemPicker({
  items,
  selectedPath,
  onPick,
}: {
  items: McItemEntry[];
  selectedPath: string | null;
  onPick: (path: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | 'items' | 'blocks'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = items.filter((item) => {
      if (kind === 'items' && item.category === 'block') return false;
      if (kind === 'blocks' && item.category !== 'block') return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q);
    });
    if (!q) {
      list = [...list].sort(
        (a, b) => (POPULAR_INDEX.get(a.id) ?? 9999) - (POPULAR_INDEX.get(b.id) ?? 9999),
      );
    }
    return list;
  }, [items, query, kind]);

  const visible = filtered.slice(0, MAX_RESULTS);

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search items and blocks…"
          className="h-10 bg-background/60 text-base md:text-base lg:h-9 lg:text-sm"
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {(['all', 'items', 'blocks'] as const).map((option) => (
          <button
            key={option}
            type="button"
            className={chipClass(kind === option)}
            onClick={() => setKind(option)}
          >
            {option === 'all' ? 'All' : option === 'items' ? 'Items' : 'Blocks'}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-1 self-center font-mono text-[10px] text-muted-foreground">
          {query.trim() ? `${filtered.length} match${filtered.length === 1 ? '' : 'es'}` : 'Popular'}
          {filtered.length > MAX_RESULTS && (
            <InfoTip label="About item search results">
              Showing the first {MAX_RESULTS} matches. Keep typing to narrow the list.
            </InfoTip>
          )}
        </span>
      </div>
      <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto border border-border bg-background/60 p-1.5">
        {visible.map((item) => (
          <button
            key={item.id}
            type="button"
            title={item.name}
            onClick={() => onPick(item.path)}
            className={cn(
              'flex min-h-10 min-w-0 items-center gap-2 border px-1.5 py-1.5 text-left text-xs transition-colors lg:min-h-0 lg:py-1 lg:text-[11px]',
              selectedPath === item.path
                ? 'border-primary bg-primary/15 text-foreground'
                : 'border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground',
            )}
          >
            <AssetImg
              src={item.path}
              alt=""
              loading="lazy"
              className="h-7 w-7 shrink-0 object-contain lg:h-6 lg:w-6"
              style={{ imageRendering: 'pixelated' }}
            />
            <span className="truncate">{item.name}</span>
          </button>
        ))}
        {visible.length === 0 && (
          <p className="col-span-2 py-4 text-center text-xs text-muted-foreground">
            No items match "{query}".
          </p>
        )}
      </div>
    </div>
  );
}

export function SlotEditor({
  slotLabel,
  slot,
  items,
  onSetItem,
  onSetCount,
  onClear,
  itemsError,
}: {
  slotLabel: string;
  slot: McItemSlot | undefined;
  items: McItemEntry[];
  onSetItem: (path: string) => void;
  onSetCount: (count: number) => void;
  onClear: () => void;
  itemsError: string | null;
}) {
  const count = slot?.count ?? 1;
  return (
    <div className="space-y-3 border border-border bg-background/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <SectionLabel>{slotLabel}</SectionLabel>
        {slot?.item && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 px-2.5 text-xs text-destructive lg:h-7 lg:px-2"
            onClick={onClear}
          >
            <IconTrash className="mr-1 h-3.5 w-3.5" /> Remove
          </Button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-border bg-card">
          {slot?.item ? (
            <AssetImg
              src={slot.item}
              alt=""
              className="h-full w-full object-contain p-0.5"
              style={{ imageRendering: 'pixelated' }}
            />
          ) : (
            <span className="text-[10px] text-muted-foreground">Empty</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5">
            <Label htmlFor="slot-count" className="text-xs">
              Count
            </Label>
            <InfoTip label="About stack counts">
              Counts above 1 show as a stack number on the item.
            </InfoTip>
          </span>
          <Input
            id="slot-count"
            type="number"
            min={1}
            max={999}
            value={count}
            disabled={!slot?.item}
            onChange={(event) => {
              const next = Number(event.target.value);
              onSetCount(Number.isFinite(next) ? Math.min(999, Math.max(1, Math.floor(next))) : 1);
            }}
            className="h-10 w-20 text-base md:text-base lg:h-8 lg:text-sm"
          />
        </div>
      </div>
      {itemsError ? (
        <p className="text-xs text-destructive">{itemsError}</p>
      ) : (
        <ItemPicker items={items} selectedPath={slot?.item ?? null} onPick={onSetItem} />
      )}
    </div>
  );
}

export function SlotButton({
  slot,
  label,
  active,
  selected,
  onClick,
}: {
  slot: McItemSlot | undefined;
  label: string;
  active: boolean;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'relative flex aspect-square items-center justify-center border bg-card transition-colors',
        active ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-primary/60',
      )}
    >
      {slot?.item && (
        <AssetImg
          src={slot.item}
          alt=""
          className="h-full w-full object-contain p-0.5"
          style={{ imageRendering: 'pixelated' }}
        />
      )}
      {slot?.item && slot.count > 1 && (
        <span className="pointer-events-none absolute bottom-0 right-0.5 text-[10px] font-bold leading-none text-white [text-shadow:1px_1px_0_#000]">
          {slot.count}
        </span>
      )}
      {selected && <span className="absolute left-0.5 top-0.5 h-1.5 w-1.5 bg-primary" />}
    </button>
  );
}
