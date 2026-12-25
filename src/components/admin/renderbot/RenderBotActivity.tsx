import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  IconEye,
  IconHistory,
  IconRefresh,
} from '@tabler/icons-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { fetchRenderBotActions, type RenderBotAction } from '@/lib/renderbotAnalytics';
import { cn } from '@/lib/utils';
import { DataViewer, EmptyState, ErrorPanel, LoadingPanel, Pagination } from './shared';
import { formatDateTime, formatNumber, truncateKey } from './utils';

const PAGE_SIZE = 25;

const parseDetail = (detail: string | null): unknown => {
  if (detail === null) return null;
  try {
    return JSON.parse(detail);
  } catch {
    return detail;
  }
};

const actionTone = (action: string): string => {
  if (action.includes('delete') || action.includes('purge')) return 'border-destructive/40 text-destructive';
  if (action.includes('update')) return 'border-sky-500/40 text-sky-400';
  return '';
};

export default function RenderBotActivity() {
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<RenderBotAction | null>(null);

  const query = useQuery({
    queryKey: ['renderbot', 'actions', { limit: PAGE_SIZE, offset }],
    queryFn: ({ signal }) => fetchRenderBotActions({ limit: PAGE_SIZE, offset }, signal),
    retry: false,
  });

  const rows = query.data?.rows ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl">Activity trail</h2>
          <p className="text-sm text-muted-foreground">
            Recent admin actions recorded by the RenderBot analytics service.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => query.refetch()}
          disabled={query.isFetching}
        >
          <IconRefresh className={cn('mr-1 h-4 w-4', query.isFetching && 'animate-spin')} />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <IconHistory className="h-5 w-5 text-primary" />
            Recent admin actions
          </CardTitle>
          <CardDescription>
            {query.data
              ? `${formatNumber(query.data.total)} recorded action${query.data.total === 1 ? '' : 's'}`
              : 'Every edit, deletion, and cache purge is attributed to the admin who made it.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {query.isPending ? (
            <div className="p-4">
              <LoadingPanel rows={5} />
            </div>
          ) : query.isError ? (
            <div className="p-4">
              <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load activity" />
            </div>
          ) : rows.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="No admin actions yet"
                description="Edits, deletions, and cache purges from this admin panel will be listed here."
                icon={IconHistory}
              />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead>Detail</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id} className="cursor-pointer" onClick={() => setSelected(row)}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        <div>{formatDateTime(row.created_at)}</div>
                        <div className="font-mono text-[11px]">#{row.id}</div>
                      </TableCell>
                      <TableCell className="max-w-[180px] truncate text-xs">
                        {row.actor ?? 'Unknown'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn('font-mono text-[11px]', actionTone(row.action))}>
                          {row.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-[200px]">
                        <code className="block truncate font-mono text-xs" title={row.target ?? undefined}>
                          {row.target ? truncateKey(row.target, 34) : '-'}
                        </code>
                      </TableCell>
                      <TableCell className="max-w-[220px]">
                        {row.detail ? (
                          <span className="line-clamp-1 font-mono text-xs text-muted-foreground" title={row.detail}>
                            {row.detail}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`View action ${row.id}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelected(row);
                          }}
                        >
                          <IconEye className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pagination
                total={query.data?.total ?? 0}
                limit={PAGE_SIZE}
                offset={offset}
                onOffsetChange={setOffset}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selected ? `Action #${selected.id}` : 'Action detail'}</DialogTitle>
            <DialogDescription>
              {selected ? `${formatDateTime(selected.created_at)} by ${selected.actor ?? 'Unknown'}` : ''}
            </DialogDescription>
          </DialogHeader>
          {selected ? (
            <div className="space-y-4">
              <dl className="grid gap-3 border border-border/60 bg-muted/20 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Action</dt>
                  <dd className="font-mono text-xs">{selected.action}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Actor</dt>
                  <dd className="break-all text-xs">{selected.actor ?? 'Unknown'}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Target</dt>
                  <dd className="break-all font-mono text-xs">{selected.target ?? '-'}</dd>
                </div>
              </dl>
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Detail</h3>
                <DataViewer value={parseDetail(selected.detail)} emptyLabel="No detail recorded." />
              </section>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
