import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IconEye,
  IconListCheck,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  deleteRenderBotChecks,
  fetchRenderBotChecks,
  fetchRenderBotServers,
  renderBotErrorToast,
  type RenderBotCheck,
} from '@/lib/renderbotAnalytics';
import { cn } from '@/lib/utils';
import { CheckDetailDialog } from './CheckDetailDialog';
import { CachedBadge, ConfirmDialog, EmptyState, ErrorPanel, LoadingPanel, Pagination, StatusBadge } from './shared';
import { formatDateTime, formatDuration, formatNumber, useInvalidateRenderBot } from './utils';

const PAGE_SIZE = 25;
const MAX_BULK_DELETE = 500;

const CHECK_SORTS = [
  { value: 'date', label: 'Date' },
  { value: 'user', label: 'User' },
  { value: 'guild', label: 'Server' },
  { value: 'command', label: 'Command' },
  { value: 'source', label: 'Source' },
  { value: 'duration', label: 'Duration' },
  { value: 'status', label: 'Status' },
];

const SOURCES = ['url', 'file', 'image', 'thumbnail'];

export default function RenderBotChecks() {
  const invalidate = useInvalidateRenderBot();

  const [searchInput, setSearchInput] = useState('');
  const [userIdInput, setUserIdInput] = useState('');
  const [q, setQ] = useState('');
  const [userId, setUserId] = useState('');
  const [guildId, setGuildId] = useState('all');
  const [status, setStatus] = useState('all');
  const [source, setSource] = useState('all');
  const [cache, setCache] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sort, setSort] = useState('date');
  const [dir, setDir] = useState('desc');
  const [offset, setOffset] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [selectedCheckId, setSelectedCheckId] = useState<number | null>(null);
  const [confirmBulk, setConfirmBulk] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextQ = searchInput.trim();
      const nextUser = userIdInput.trim();
      if (nextQ !== q || nextUser !== userId) {
        setQ(nextQ);
        setUserId(nextUser);
        setOffset(0);
        setSelectedIds(new Set());
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, userIdInput, q, userId]);

  const serversQuery = useQuery({
    queryKey: ['renderbot', 'servers'],
    queryFn: ({ signal }) => fetchRenderBotServers(true, signal),
    retry: false,
  });

  const params = useMemo(
    () => ({
      limit: PAGE_SIZE,
      offset,
      sort,
      dir,
      user_id: userId || undefined,
      guild_id: guildId === 'all' ? undefined : guildId,
      status: status === 'all' ? undefined : status,
      source: source === 'all' ? undefined : source,
      cache: cache === 'all' ? null : cache === 'cached',
      q: q || undefined,
      from: fromDate ? `${fromDate}T00:00:00.000Z` : undefined,
      to: toDate ? `${toDate}T23:59:59.999Z` : undefined,
    }),
    [offset, sort, dir, userId, guildId, status, source, cache, q, fromDate, toDate],
  );

  const query = useQuery({
    queryKey: ['renderbot', 'checks', params],
    queryFn: ({ signal }) => fetchRenderBotChecks(params, signal),
    retry: false,
  });

  const rows = query.data?.rows ?? [];
  const pageIds = useMemo(() => (query.data?.rows ?? []).map((row) => row.id), [query.data]);
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;
  const allOnPage = pageIds.length > 0 && selectedOnPage === pageIds.length;

  const resetFilter = () => {
    setOffset(0);
    setSelectedIds(new Set());
  };

  const toggleRow = (id: number) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        if (next.size >= MAX_BULK_DELETE) {
          toast.error(`At most ${MAX_BULK_DELETE} checks can be deleted at once.`);
          return previous;
        }
        next.add(id);
      }
      return next;
    });
  };

  const togglePage = () => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (allOnPage) {
        for (const id of pageIds) next.delete(id);
      } else {
        for (const id of pageIds) {
          if (next.size >= MAX_BULK_DELETE) break;
          next.add(id);
        }
      }
      return next;
    });
  };

  const clearFilters = () => {
    setSearchInput('');
    setUserIdInput('');
    setQ('');
    setUserId('');
    setGuildId('all');
    setStatus('all');
    setSource('all');
    setCache('all');
    setFromDate('');
    setToDate('');
    setSort('date');
    setDir('desc');
    setOffset(0);
    setSelectedIds(new Set());
  };

  const filtersActive =
    Boolean(q || userId) ||
    guildId !== 'all' ||
    status !== 'all' ||
    source !== 'all' ||
    cache !== 'all' ||
    Boolean(fromDate || toDate);

  const bulkDelete = useMutation({
    mutationFn: (ids: number[]) => deleteRenderBotChecks(ids),
    onSuccess: (result) => {
      toast.success(
        `Deleted ${formatNumber(result.deleted)} of ${formatNumber(result.requested)} selected check${result.requested === 1 ? '' : 's'}`,
      );
      setConfirmBulk(false);
      setSelectedIds(new Set());
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const guildOptionLabel = (guild: { id: string; label: string | null; name: string | null }) =>
    guild.label || guild.name || guild.id;

  const CheckRow = ({ check }: { check: RenderBotCheck }) => {
    const checked = selectedIds.has(check.id);
    return (
      <TableRow
        className="cursor-pointer"
        data-state={checked ? 'selected' : undefined}
        onClick={() => setSelectedCheckId(check.id)}
      >
        <TableCell className="w-10" onClick={(event) => event.stopPropagation()}>
          <Checkbox
            checked={checked}
            onCheckedChange={() => toggleRow(check.id)}
            aria-label={`Select check ${check.id}`}
          />
        </TableCell>
        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
          <div>{formatDateTime(check.created_at)}</div>
          <div className="font-mono text-[11px]">#{check.id}</div>
        </TableCell>
        <TableCell className="max-w-[180px]">
          <div className="truncate text-sm font-medium">
            {check.user.display_name ?? check.user.username ?? check.user.id}
          </div>
          <div className="truncate font-mono text-[11px] text-muted-foreground">
            {check.user.username ? `@${check.user.username} ` : ''}
            {check.user.id}
          </div>
        </TableCell>
        <TableCell className="max-w-[160px]">
          <div className="truncate text-xs">
            {check.guild ? (check.guild.name ?? check.guild.id) : 'Direct message'}
          </div>
          {check.guild ? (
            <div className="truncate font-mono text-[11px] text-muted-foreground">
              {check.guild.id}
            </div>
          ) : null}
        </TableCell>
        <TableCell className="max-w-[240px]">
          <div className="truncate font-mono text-xs">{check.command}</div>
          {check.request ? (
            <div className="truncate text-xs text-muted-foreground" title={check.request}>
              {check.request}
            </div>
          ) : null}
        </TableCell>
        <TableCell className="font-mono text-xs">{check.source ?? '-'}</TableCell>
        <TableCell>
          <StatusBadge status={check.status} />
        </TableCell>
        <TableCell>
          <CachedBadge cached={check.from_cache} />
        </TableCell>
        <TableCell className="whitespace-nowrap font-mono text-xs">
          {formatDuration(check.duration_ms)}
        </TableCell>
        <TableCell className="max-w-[150px]">
          {check.note ? (
            <span className="line-clamp-2 text-xs text-muted-foreground" title={check.note}>
              {check.note}
            </span>
          ) : (
            <span className="text-muted-foreground">-</span>
          )}
        </TableCell>
        <TableCell className="text-right">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`View check ${check.id}`}
            onClick={(event) => {
              event.stopPropagation();
              setSelectedCheckId(check.id);
            }}
          >
            <IconEye className="h-4 w-4" />
          </Button>
        </TableCell>
      </TableRow>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl">Checks</h2>
          <p className="text-sm text-muted-foreground">
            Every recorded RenderBot check across music, images, and thumbnails.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {selectedIds.size > 0 ? (
            <>
              <span className="text-xs text-muted-foreground">
                {formatNumber(selectedIds.size)} selected
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear selection
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="border-destructive/50 text-destructive hover:bg-destructive/10"
                onClick={() => setConfirmBulk(true)}
              >
                <IconTrash className="mr-1 h-4 w-4" />
                Delete selected ({formatNumber(selectedIds.size)})
              </Button>
            </>
          ) : null}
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
      </div>

      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 lg:max-w-sm">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search request, user, or user id"
                className="pl-9"
                aria-label="Search checks"
              />
            </div>
            <Input
              value={userIdInput}
              onChange={(event) => setUserIdInput(event.target.value)}
              placeholder="User id"
              className="w-[170px]"
              aria-label="Filter by user id"
            />
            <Select
              value={guildId}
              onValueChange={(value) => {
                setGuildId(value);
                resetFilter();
              }}
            >
              <SelectTrigger className="w-[190px]" aria-label="Filter by server">
                <SelectValue placeholder="All servers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All servers</SelectItem>
                <SelectItem value="dm">Direct messages</SelectItem>
                {(serversQuery.data?.guilds ?? []).map((guild) => (
                  <SelectItem key={guild.id} value={guild.id}>
                    {guildOptionLabel(guild)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={status}
              onValueChange={(value) => {
                setStatus(value);
                resetFilter();
              }}
            >
              <SelectTrigger className="w-[130px]" aria-label="Filter by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="ok">OK</SelectItem>
                <SelectItem value="error">Error</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={source}
              onValueChange={(value) => {
                setSource(value);
                resetFilter();
              }}
            >
              <SelectTrigger className="w-[140px]" aria-label="Filter by source">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                {SOURCES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={cache}
              onValueChange={(value) => {
                setCache(value);
                resetFilter();
              }}
            >
              <SelectTrigger className="w-[135px]" aria-label="Filter by cache">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any cache</SelectItem>
                <SelectItem value="cached">Cached only</SelectItem>
                <SelectItem value="fresh">Fresh only</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">From</span>
              <Input
                type="date"
                value={fromDate}
                onChange={(event) => {
                  setFromDate(event.target.value);
                  resetFilter();
                }}
                className="w-[150px]"
                aria-label="Checks from date"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">To</span>
              <Input
                type="date"
                value={toDate}
                onChange={(event) => {
                  setToDate(event.target.value);
                  resetFilter();
                }}
                className="w-[150px]"
                aria-label="Checks to date"
              />
            </div>
            <Select
              value={sort}
              onValueChange={(value) => {
                setSort(value);
                resetFilter();
              }}
            >
              <SelectTrigger className="w-[145px]" aria-label="Sort checks">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHECK_SORTS.map((option) => (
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
            {filtersActive ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <IconX className="mr-1 h-4 w-4" />
                Clear filters
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {query.isPending ? (
        <Card>
          <CardContent className="p-4">
            <LoadingPanel rows={6} />
          </CardContent>
        </Card>
      ) : query.isError ? (
        <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load checks" />
      ) : rows.length === 0 ? (
        <EmptyState
          title={filtersActive ? 'No checks match these filters' : 'No checks recorded yet'}
          description={
            filtersActive
              ? 'Adjust or clear the filters to see more checks.'
              : 'Checks appear here as people use RenderBot.'
          }
          icon={IconListCheck}
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={allOnPage ? true : selectedOnPage > 0 ? 'indeterminate' : false}
                      onCheckedChange={togglePage}
                      aria-label="Select all checks on this page"
                    />
                  </TableHead>
                  <TableHead>When</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Server</TableHead>
                  <TableHead>Command / request</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Cache</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((check) => (
                  <CheckRow key={check.id} check={check} />
                ))}
              </TableBody>
            </Table>
            <Pagination
              total={query.data?.total ?? 0}
              limit={PAGE_SIZE}
              offset={offset}
              onOffsetChange={setOffset}
            />
          </CardContent>
        </Card>
      )}

      <CheckDetailDialog checkId={selectedCheckId} onClose={() => setSelectedCheckId(null)} />

      <ConfirmDialog
        open={confirmBulk}
        onOpenChange={setConfirmBulk}
        title={`Delete ${formatNumber(selectedIds.size)} selected check${selectedIds.size === 1 ? '' : 's'}?`}
        description={`Permanently delete ${formatNumber(selectedIds.size)} selected check${selectedIds.size === 1 ? '' : 's'} (${[...selectedIds]
          .slice(0, 12)
          .map((id) => `#${id}`)
          .join(', ')}${selectedIds.size > 12 ? ', ...' : ''}). This cannot be undone.`}
        confirmLabel={`Delete ${formatNumber(selectedIds.size)} checks`}
        onConfirm={() => bulkDelete.mutate([...selectedIds])}
      />
    </div>
  );
}
