import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IconDatabase,
  IconEye,
  IconPhoto,
  IconRefresh,
  IconSearch,
  IconTrash,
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
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  deleteRenderBotCacheEntry,
  deleteRenderBotImageCacheEntry,
  fetchRenderBotCache,
  fetchRenderBotCacheEntry,
  fetchRenderBotImageCache,
  purgeRenderBotAllCache,
  purgeRenderBotExpiredCache,
  renderBotErrorToast,
  type RenderBotCacheEntry,
} from '@/lib/renderbotAnalytics';
import { cn } from '@/lib/utils';
import { ConfirmDialog, CopyButton, DataViewer, EmptyState, ErrorPanel, LoadingPanel, Pagination } from './shared';
import { formatBytes, formatDateTime, formatNumber, truncateKey, useInvalidateRenderBot } from './utils';

const PAGE_SIZE = 25;

const CACHE_SORTS = [
  { value: 'created', label: 'Created' },
  { value: 'expires', label: 'Expires' },
  { value: 'size', label: 'Size' },
  { value: 'key', label: 'Key' },
];

const CacheDetailDialog = ({
  cacheKey,
  onClose,
  onRequestDelete,
}: {
  cacheKey: string | null;
  onClose: () => void;
  onRequestDelete: (key: string) => void;
}) => {
  const query = useQuery({
    queryKey: ['renderbot', 'cache-entry', cacheKey],
    queryFn: ({ signal }) => fetchRenderBotCacheEntry(cacheKey as string, signal),
    enabled: cacheKey !== null,
    retry: false,
  });

  const detail = query.data;

  return (
    <Dialog
      open={cacheKey !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Research cache entry</DialogTitle>
          <DialogDescription>Stored engine research result and its cache metadata.</DialogDescription>
        </DialogHeader>

        {cacheKey ? (
          <div className="flex items-start gap-2 border border-border/60 bg-muted/20 p-3">
            <code className="min-w-0 flex-1 break-all font-mono text-xs">{cacheKey}</code>
            <CopyButton text={cacheKey} label="Copy full cache key" />
          </div>
        ) : null}

        {query.isPending ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : query.isError ? (
          <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load cache entry" />
        ) : detail ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className={detail.expired ? 'border-amber-500/40 text-amber-400' : 'border-green-500/40 text-green-400'}
              >
                {detail.expired ? 'Expired' : 'Live'}
              </Badge>
              {detail.source ? <Badge variant="secondary">{detail.source}</Badge> : null}
              {detail.status ? <Badge variant="outline">{detail.status}</Badge> : null}
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto h-7 w-7"
                onClick={() => query.refetch()}
                aria-label="Refresh cache entry"
              >
                <IconRefresh className={cn('h-4 w-4', query.isFetching && 'animate-spin')} />
              </Button>
            </div>

            <dl className="grid gap-3 border border-border/60 bg-muted/20 p-4 text-sm sm:grid-cols-2">
              {[
                ['Kind', detail.kind ?? '-'],
                ['Version', detail.version ?? '-'],
                ['Source', detail.source ?? '-'],
                ['Resource id', detail.resource_id ?? '-'],
                ['Prompt version', detail.prompt_version ?? '-'],
                ['Model chain', detail.model_chain ?? '-'],
                ['Model', detail.model ?? '-'],
                ['Status', detail.status ?? '-'],
                ['Created', formatDateTime(detail.created_at)],
                ['Expires', formatDateTime(detail.expires_at)],
                ['Size', formatBytes(detail.bytes)],
              ].map(([term, value]) => (
                <div key={term} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{term}</dt>
                  <dd className="break-words font-mono text-xs">{value}</dd>
                </div>
              ))}
            </dl>

            {detail.summary ? (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Summary</h3>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{detail.summary}</p>
              </section>
            ) : null}

            {detail.verdicts ? (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Usage verdicts</h3>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="outline">Video: {detail.verdicts.video ?? '-'}</Badge>
                  <Badge variant="outline">Social: {detail.verdicts.social ?? '-'}</Badge>
                  <Badge variant="outline">Reality TV: {detail.verdicts.reality ?? '-'}</Badge>
                </div>
              </section>
            ) : null}

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Cached value</h3>
              <DataViewer value={detail.value} emptyLabel="No parsed value stored." />
            </section>

            <div className="flex justify-end">
              <Button
                variant="outline"
                size="sm"
                className="border-destructive/50 text-destructive hover:bg-destructive/10"
                onClick={() => onRequestDelete(detail.key)}
              >
                <IconTrash className="mr-1 h-4 w-4" />
                Delete cache entry
              </Button>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const ResearchCacheSection = () => {
  const invalidate = useInvalidateRenderBot();
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [source, setSource] = useState('all');
  const [state, setState] = useState('all');
  const [sort, setSort] = useState('created');
  const [dir, setDir] = useState('desc');
  const [offset, setOffset] = useState(0);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const [confirmPurgeExpired, setConfirmPurgeExpired] = useState(false);
  const [confirmPurgeAll, setConfirmPurgeAll] = useState(false);
  const [confirmPurgeAllFinal, setConfirmPurgeAllFinal] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      if (next !== q) {
        setQ(next);
        setOffset(0);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, q]);

  const params = useMemo(
    () => ({
      limit: PAGE_SIZE,
      offset,
      q: q || undefined,
      source: source === 'all' ? undefined : source,
      state: state === 'all' ? undefined : state,
      sort,
      dir,
    }),
    [offset, q, source, state, sort, dir],
  );

  const query = useQuery({
    queryKey: ['renderbot', 'cache', params],
    queryFn: ({ signal }) => fetchRenderBotCache(params, signal),
    retry: false,
  });

  const resetFilter = () => setOffset(0);

  const deleteOne = useMutation({
    mutationFn: (key: string) => deleteRenderBotCacheEntry(key),
    onSuccess: (result, key) => {
      toast.success(result.deleted ? 'Cache entry deleted' : 'Cache entry was already gone');
      setDeleteKey(null);
      if (selectedKey === key) setSelectedKey(null);
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const purgeExpired = useMutation({
    mutationFn: () => purgeRenderBotExpiredCache(),
    onSuccess: (result) => {
      toast.success(`Purged ${formatNumber(result.deleted)} expired cache entr${result.deleted === 1 ? 'y' : 'ies'}`);
      setConfirmPurgeExpired(false);
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const purgeAll = useMutation({
    mutationFn: () => purgeRenderBotAllCache(),
    onSuccess: (result) => {
      toast.success(`Purged ${formatNumber(result.deleted)} cache entr${result.deleted === 1 ? 'y' : 'ies'}`);
      setConfirmPurgeAllFinal(false);
      setConfirmPurgeAll(false);
      setSelectedKey(null);
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const data = query.data;
  const stats = data?.stats;
  const rows = data?.rows ?? [];
  const sources = stats?.bySource ?? [];
  const sourceOptions = useMemo(() => {
    const names = (data?.stats?.bySource ?? []).map((item) => item.source);
    if (source !== 'all' && !names.includes(source)) names.push(source);
    return names;
  }, [data, source]);

  const filtersActive = Boolean(q) || source !== 'all' || state !== 'all';
  const unavailable = data && (!data.available || !stats?.available);

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <IconDatabase className="h-5 w-5 text-primary" />
              Research cache
            </CardTitle>
            <CardDescription className="break-all font-mono text-xs">
              {stats?.path ?? data?.path ?? 'No cache file configured'}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
            >
              <IconRefresh className={cn('mr-1 h-4 w-4', query.isFetching && 'animate-spin')} />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmPurgeExpired(true)}
              disabled={!stats?.available || (stats?.expired ?? 0) === 0}
            >
              Purge expired ({formatNumber(stats?.expired ?? 0)})
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-destructive/50 text-destructive hover:bg-destructive/10"
              onClick={() => setConfirmPurgeAll(true)}
              disabled={!stats?.available || (stats?.total ?? 0) === 0}
            >
              <IconTrash className="mr-1 h-4 w-4" />
              Purge all ({formatNumber(stats?.total ?? 0)})
            </Button>
          </div>
        </div>

        {stats?.available ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{formatNumber(stats.total)} total</span>
            <span>{formatNumber(stats.live)} live</span>
            <span>{formatNumber(stats.expired)} expired</span>
            <span>{formatBytes(stats.bytes)}</span>
            <span>Oldest {formatDateTime(stats.oldest)}</span>
            <span>Newest {formatDateTime(stats.newest)}</span>
          </div>
        ) : null}

        {stats?.available && sources.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {sources.map((item) => (
              <Badge key={item.source} variant="secondary" className="font-mono text-[11px]">
                {item.source}: {item.total}
              </Badge>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search key or cached value"
              className="pl-9"
              aria-label="Search research cache"
            />
          </div>
          <Select
            value={source}
            onValueChange={(value) => {
              setSource(value);
              resetFilter();
            }}
          >
            <SelectTrigger className="w-[150px]" aria-label="Filter by source">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              {sourceOptions.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={state}
            onValueChange={(value) => {
              setState(value);
              resetFilter();
            }}
          >
            <SelectTrigger className="w-[135px]" aria-label="Filter by state">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any state</SelectItem>
              <SelectItem value="live">Live</SelectItem>
              <SelectItem value="expired">Expired</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={sort}
            onValueChange={(value) => {
              setSort(value);
              resetFilter();
            }}
          >
            <SelectTrigger className="w-[140px]" aria-label="Sort research cache">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CACHE_SORTS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  Sort: {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={dir}
            onValueChange={(value) => {
              setDir(value);
              resetFilter();
            }}
          >
            <SelectTrigger className="w-[120px]" aria-label="Sort direction">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="desc">Descending</SelectItem>
              <SelectItem value="asc">Ascending</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {query.isPending ? (
          <div className="p-4">
            <LoadingPanel rows={5} />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load research cache" />
          </div>
        ) : unavailable ? (
          <div className="p-4">
            <EmptyState
              title="Research cache unavailable"
              description={stats?.error ?? 'The engine cache database could not be read on the analytics host.'}
              icon={IconDatabase}
            />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={filtersActive ? 'No cache entries match these filters' : 'Research cache is empty'}
              description={
                filtersActive
                  ? 'Adjust the search or filters to see more entries.'
                  : 'Cached engine research results will appear here.'
              }
              icon={IconDatabase}
            />
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Key</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead className="text-right">Size</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((entry: RenderBotCacheEntry) => (
                  <TableRow
                    key={entry.key}
                    className="cursor-pointer"
                    onClick={() => setSelectedKey(entry.key)}
                  >
                    <TableCell className="max-w-[320px]">
                      <div className="flex items-center gap-1">
                        <code className="min-w-0 flex-1 truncate font-mono text-xs" title={entry.key}>
                          {truncateKey(entry.key)}
                        </code>
                        <span onClick={(event) => event.stopPropagation()}>
                          <CopyButton text={entry.key} label="Copy full cache key" />
                        </span>
                      </div>
                      {entry.summary ? (
                        <p className="line-clamp-1 text-xs text-muted-foreground" title={entry.summary}>
                          {entry.summary}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{entry.source ?? '-'}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          entry.expired
                            ? 'border-amber-500/40 text-amber-400'
                            : 'border-green-500/40 text-green-400'
                        }
                      >
                        {entry.expired ? 'Expired' : 'Live'}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(entry.created_at)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(entry.expires_at)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {formatBytes(entry.bytes)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="View cache entry"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedKey(entry.key);
                          }}
                        >
                          <IconEye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Delete cache entry"
                          onClick={(event) => {
                            event.stopPropagation();
                            setDeleteKey(entry.key);
                          }}
                        >
                          <IconTrash className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              total={data?.total ?? 0}
              limit={PAGE_SIZE}
              offset={offset}
              onOffsetChange={setOffset}
            />
          </>
        )}
      </CardContent>

      <CacheDetailDialog
        cacheKey={selectedKey}
        onClose={() => setSelectedKey(null)}
        onRequestDelete={(key) => setDeleteKey(key)}
      />

      <ConfirmDialog
        open={deleteKey !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteKey(null);
        }}
        title="Delete cache entry?"
        description={
          deleteKey
            ? `Permanently delete this research cache entry (1 entry):\n${deleteKey}\nThis cannot be undone.`
            : ''
        }
        confirmLabel="Delete entry"
        onConfirm={() => deleteKey && deleteOne.mutate(deleteKey)}
      />

      <ConfirmDialog
        open={confirmPurgeExpired}
        onOpenChange={setConfirmPurgeExpired}
        title={`Purge ${formatNumber(stats?.expired ?? 0)} expired cache entr${(stats?.expired ?? 0) === 1 ? 'y' : 'ies'}?`}
        description={`Permanently delete ${formatNumber(stats?.expired ?? 0)} expired research cache entr${(stats?.expired ?? 0) === 1 ? 'y' : 'ies'}. Live entries are not touched. This cannot be undone.`}
        confirmLabel="Purge expired"
        onConfirm={() => purgeExpired.mutate()}
      />

      <ConfirmDialog
        open={confirmPurgeAll}
        onOpenChange={setConfirmPurgeAll}
        title={`Purge the entire research cache (${formatNumber(stats?.total ?? 0)} entries)?`}
        description={`This will permanently delete all ${formatNumber(stats?.total ?? 0)} research cache entries, including live ones. You will be asked to confirm one more time.`}
        confirmLabel="Continue"
        onConfirm={() => {
          setConfirmPurgeAll(false);
          setConfirmPurgeAllFinal(true);
        }}
      />

      <ConfirmDialog
        open={confirmPurgeAllFinal}
        onOpenChange={setConfirmPurgeAllFinal}
        title={`Final confirmation: delete all ${formatNumber(stats?.total ?? 0)} cache entries?`}
        description={`This permanently wipes the entire research cache (${formatNumber(stats?.total ?? 0)} entries, ${formatBytes(stats?.bytes)}). Every cached engine result will have to be recomputed. This cannot be undone.`}
        confirmLabel={`Permanently purge ${formatNumber(stats?.total ?? 0)} entries`}
        onConfirm={() => purgeAll.mutate()}
      />
    </Card>
  );
};

const ImageCacheSection = () => {
  const invalidate = useInvalidateRenderBot();
  const [offset, setOffset] = useState(0);
  const [deleteHash, setDeleteHash] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['renderbot', 'image-cache', { limit: PAGE_SIZE, offset }],
    queryFn: ({ signal }) => fetchRenderBotImageCache({ limit: PAGE_SIZE, offset }, signal),
    retry: false,
  });

  const remove = useMutation({
    mutationFn: (hash: string) => deleteRenderBotImageCacheEntry(hash),
    onSuccess: (result) => {
      toast.success(result.deleted ? 'Image verdict deleted' : 'Image verdict was already gone');
      setDeleteHash(null);
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const data = query.data;
  const stats = data?.stats;
  const rows = data?.rows ?? [];
  const unavailable = data && (!data.available || !stats?.available);

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <IconPhoto className="h-5 w-5 text-primary" />
              Image verdict cache
            </CardTitle>
            <CardDescription className="break-all font-mono text-xs">
              {stats?.path ?? 'No image cache file configured'}
            </CardDescription>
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
        {stats?.available ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>{formatNumber(stats.total)} cached verdicts</span>
            <span>{formatNumber(stats.flags)} flags</span>
            <span>{formatNumber(stats.pendingFlags)} pending flags</span>
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        {query.isPending ? (
          <div className="p-4">
            <LoadingPanel rows={4} />
          </div>
        ) : query.isError ? (
          <div className="p-4">
            <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load image cache" />
          </div>
        ) : unavailable ? (
          <div className="p-4">
            <EmptyState
              title="Image verdict cache unavailable"
              description={stats?.error ?? 'The image cache database could not be read on the analytics host.'}
              icon={IconPhoto}
            />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="Image verdict cache is empty"
              description="Cached image verdicts will appear here."
              icon={IconPhoto}
            />
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Image hash</TableHead>
                  <TableHead>Verdict</TableHead>
                  <TableHead className="text-right">Confidence</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Generator</TableHead>
                  <TableHead>AI generated</TableHead>
                  <TableHead className="text-right">Size</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.image_hash}>
                    <TableCell className="max-w-[220px]">
                      <div className="flex items-center gap-1">
                        <code className="min-w-0 flex-1 truncate font-mono text-xs" title={row.image_hash}>
                          {truncateKey(row.image_hash, 28)}
                        </code>
                        <CopyButton text={row.image_hash} label="Copy image hash" />
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {row.verdict ?? '-'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {typeof row.confidence === 'number' ? row.confidence.toFixed(3) : '-'}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.source ?? '-'}</TableCell>
                    <TableCell className="max-w-[140px] truncate text-xs">{row.generator ?? '-'}</TableCell>
                    <TableCell className="text-xs">
                      {row.ai_generated === null || row.ai_generated === undefined
                        ? '-'
                        : row.ai_generated
                          ? 'Yes'
                          : 'No'}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {row.bytes === null ? '-' : formatBytes(row.bytes)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(row.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Delete image verdict"
                        onClick={() => setDeleteHash(row.image_hash)}
                      >
                        <IconTrash className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              total={data?.total ?? 0}
              limit={PAGE_SIZE}
              offset={offset}
              onOffsetChange={setOffset}
            />
          </>
        )}
      </CardContent>

      <ConfirmDialog
        open={deleteHash !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteHash(null);
        }}
        title="Delete image verdict?"
        description={
          deleteHash
            ? `Permanently delete 1 cached image verdict for hash:\n${deleteHash}\nThis cannot be undone.`
            : ''
        }
        confirmLabel="Delete verdict"
        onConfirm={() => deleteHash && remove.mutate(deleteHash)}
      />
    </Card>
  );
};

export default function RenderBotCaches() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl">Caches</h2>
        <p className="text-sm text-muted-foreground">
          Engine research cache entries and cached image verdicts.
        </p>
      </div>
      <ResearchCacheSection />
      <ImageCacheSection />
    </div>
  );
}
