import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconDatabase,
  IconRefresh,
} from '@tabler/icons-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import {
  isRenderBotAuthError,
  renderBotErrorMessage,
} from '@/lib/renderbotAnalytics';
import { formatNumber } from './utils';

export const ErrorPanel = ({
  error,
  onRetry,
  title = 'Could not load RenderBot data',
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) => {
  const authError = isRenderBotAuthError(error);
  return (
    <Alert variant="destructive">
      <IconAlertTriangle className="h-4 w-4" />
      <AlertTitle>
        {authError ? 'Sign in as an admin to view RenderBot data' : title}
      </AlertTitle>
      <AlertDescription className="space-y-3">
        <p>{renderBotErrorMessage(error)}</p>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <IconRefresh className="mr-1 h-4 w-4" />
            Try again
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
};

export const LoadingPanel = ({ rows = 4 }: { rows?: number }) => (
  <div className="space-y-3">
    {Array.from({ length: rows }).map((_, index) => (
      <Skeleton key={index} className="h-12 w-full" />
    ))}
  </div>
);

export const EmptyState = ({
  title,
  description,
  icon: Icon = IconDatabase,
}: {
  title: string;
  description?: string;
  icon?: typeof IconDatabase;
}) => (
  <div className="flex flex-col items-center justify-center gap-2 border border-dashed border-border/60 bg-muted/30 px-6 py-12 text-center">
    <Icon className="h-8 w-8 text-muted-foreground/60" />
    <p className="font-medium">{title}</p>
    {description ? <p className="max-w-md text-sm text-muted-foreground">{description}</p> : null}
  </div>
);

export const ConfirmDialog = ({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Delete',
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  children?: ReactNode;
}) => (
  <AlertDialog open={open} onOpenChange={onOpenChange}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription className="whitespace-pre-line">{description}</AlertDialogDescription>
      </AlertDialogHeader>
      {children}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction
          onClick={onConfirm}
          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
        >
          {confirmLabel}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

export const Pagination = ({
  total,
  limit,
  offset,
  onOffsetChange,
}: {
  total: number;
  limit: number;
  offset: number;
  onOffsetChange: (offset: number) => void;
}) => {
  if (total <= 0) return null;
  const start = total === 0 ? 0 : Math.min(offset + 1, total);
  const end = Math.min(offset + limit, total);
  const page = Math.floor(offset / limit) + 1;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 px-4 py-3 text-sm text-muted-foreground">
      <span>
        Showing {formatNumber(start)}-{formatNumber(end)} of {formatNumber(total)}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={offset <= 0}
          onClick={() => onOffsetChange(Math.max(0, offset - limit))}
        >
          <IconChevronLeft className="h-4 w-4" />
          Previous
        </Button>
        <span className="px-1 font-mono text-xs">
          {page} / {pageCount}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={offset + limit >= total}
          onClick={() => onOffsetChange(offset + limit)}
        >
          Next
          <IconChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
};

export const CopyButton = ({ text, label = 'Copy' }: { text: string; label?: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success('Copied to clipboard');
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };
  return (
    <Button variant="ghost" size="icon" onClick={copy} aria-label={label} title={label}>
      {copied ? <IconCheck className="h-4 w-4 text-green-400" /> : <IconCopy className="h-4 w-4" />}
    </Button>
  );
};

export const StatusBadge = ({ status }: { status?: string | null }) => {
  const value = (status ?? 'unknown').toLowerCase();
  const ok = value === 'ok';
  const error = value === 'error';
  return (
    <Badge
      variant="outline"
      className={cn(
        'font-mono text-[11px] uppercase',
        ok && 'border-green-500/40 text-green-400',
        error && 'border-red-500/40 text-red-400',
      )}
    >
      {value}
    </Badge>
  );
};

export const CachedBadge = ({ cached }: { cached?: boolean | null }) => {
  if (cached === null || cached === undefined) {
    return <span className="text-muted-foreground">-</span>;
  }
  return (
    <Badge
      variant="outline"
      className={cn(
        'font-mono text-[11px] uppercase',
        cached && 'border-sky-500/40 text-sky-400',
      )}
    >
      {cached ? 'cached' : 'fresh'}
    </Badge>
  );
};

const ReadableValue = ({ value, depth = 0 }: { value: unknown; depth?: number }) => {
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">null</span>;
  }
  if (typeof value === 'string') {
    if (/^https?:\/\//i.test(value)) {
      return (
        <a
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-primary hover:underline"
        >
          {value}
        </a>
      );
    }
    return <span className="whitespace-pre-wrap break-words">{value}</span>;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return <span className="font-mono">{String(value)}</span>;
  }
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-muted-foreground">[]</span>;
    return (
      <div className="space-y-2">
        {value.map((item, index) => (
          <div key={index} className="border-l-2 border-border/60 pl-3">
            {depth > 0 || (typeof item === 'object' && item !== null) ? (
              <div className="mb-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                #{index + 1}
              </div>
            ) : null}
            <ReadableValue value={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    if (!entries.length) return <span className="text-muted-foreground">{'{}'}</span>;
    return (
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(110px,190px)_1fr]">
        {entries.map(([key, child]) => (
          <div key={key} className="contents">
            <dt className="break-words pt-0.5 font-mono text-xs text-muted-foreground">{key}</dt>
            <dd className="min-w-0 text-sm">
              <ReadableValue value={child} depth={depth + 1} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return <span>{String(value)}</span>;
};

export const DataViewer = ({
  value,
  emptyLabel = 'No stored value.',
}: {
  value: unknown;
  emptyLabel?: string;
}) => {
  const [mode, setMode] = useState<'readable' | 'raw'>('readable');
  if (value === null || value === undefined) {
    return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
  }
  return (
    <div className="space-y-3">
      <ToggleGroup
        value={mode}
        onValueChange={(next) => next && setMode(next as 'readable' | 'raw')}
        variant="outline"
        size="sm"
        className="justify-start"
      >
        <ToggleGroupItem value="readable">Readable</ToggleGroupItem>
        <ToggleGroupItem value="raw">Raw JSON</ToggleGroupItem>
      </ToggleGroup>
      <div className="max-h-[440px] overflow-auto border border-border/60 bg-background/60 p-3">
        {mode === 'raw' ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-xs">
            {JSON.stringify(value, null, 2)}
          </pre>
        ) : (
          <div className="text-sm">
            <ReadableValue value={value} />
          </div>
        )}
      </div>
    </div>
  );
};
