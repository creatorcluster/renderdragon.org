import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { IconEye, IconRefresh, IconSearch, IconTrash, IconUsers } from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  deleteRenderBotUser,
  fetchRenderBotUser,
  fetchRenderBotUsers,
  renderBotErrorToast,
  updateRenderBotUser,
  type RenderBotUserRow,
} from '@/lib/renderbotAnalytics';
import { cn } from '@/lib/utils';
import { CachedBadge, ConfirmDialog, EmptyState, ErrorPanel, LoadingPanel, Pagination, StatusBadge } from './shared';
import { formatDateTime, formatDuration, formatNumber, useInvalidateRenderBot } from './utils';

const PAGE_SIZE = 25;

const SORTS = [
  { value: 'checks', label: 'Most checks' },
  { value: 'name', label: 'Name' },
  { value: 'last_seen', label: 'Last seen' },
  { value: 'first_seen', label: 'First seen' },
  { value: 'cached', label: 'Most cached' },
];

const UserAvatar = ({ name, avatarUrl }: { name: string; avatarUrl: string | null }) => {
  const [failed, setFailed] = useState(false);
  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt=""
        loading="lazy"
        className="h-8 w-8 shrink-0 rounded-full border border-border/60 bg-muted object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-muted text-xs font-medium uppercase text-muted-foreground">
      {name.slice(0, 1) || '?'}
    </span>
  );
};

const UserIdentity = ({ user }: { user: Pick<RenderBotUserRow, 'name' | 'username' | 'id' | 'avatar_url'> }) => (
  <div className="flex min-w-0 items-center gap-3">
    <UserAvatar name={user.name} avatarUrl={user.avatar_url} />
    <div className="min-w-0">
      <div className="truncate font-medium">{user.name}</div>
      <div className="truncate font-mono text-[11px] text-muted-foreground">
        {user.username ? `@${user.username} ` : ''}
        {user.id}
      </div>
    </div>
  </div>
);

const UserDetailSheet = ({
  userId,
  onClose,
}: {
  userId: string | null;
  onClose: () => void;
}) => {
  const invalidate = useInvalidateRenderBot();
  const [displayName, setDisplayName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const query = useQuery({
    queryKey: ['renderbot', 'user', userId],
    queryFn: ({ signal }) => fetchRenderBotUser(userId as string, signal),
    enabled: userId !== null,
    retry: false,
  });

  useEffect(() => {
    if (query.data) setDisplayName(query.data.display_name ?? '');
  }, [query.data]);

  useEffect(() => {
    if (userId === null) setConfirmDelete(false);
  }, [userId]);

  const detail = query.data;

  const saveName = useMutation({
    mutationFn: () =>
      updateRenderBotUser(userId as string, {
        display_name: displayName.trim() ? displayName.trim() : null,
      }),
    onSuccess: () => {
      toast.success('Display name updated');
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const deleteUser = useMutation({
    mutationFn: () => deleteRenderBotUser(userId as string),
    onSuccess: (result) => {
      toast.success(
        `Deleted user and ${formatNumber(result.requests_deleted)} recorded check${result.requests_deleted === 1 ? '' : 's'}`,
      );
      setConfirmDelete(false);
      onClose();
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  return (
    <>
      <Sheet
        open={userId !== null}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{detail ? detail.name : 'User details'}</SheetTitle>
            <SheetDescription className="font-mono text-xs">
              {detail ? detail.id : 'Loading user data...'}
            </SheetDescription>
          </SheetHeader>

          {query.isPending ? (
            <div className="mt-6 space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : query.isError ? (
            <div className="mt-6">
              <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load user" />
            </div>
          ) : detail ? (
            <div className="mt-6 space-y-6">
              <div className="flex items-center justify-between gap-3">
                <UserIdentity
                  user={{
                    name: detail.name,
                    username: detail.username,
                    id: detail.id,
                    avatar_url: detail.avatar_url,
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => query.refetch()}
                  aria-label="Refresh user"
                >
                  <IconRefresh className={cn('h-4 w-4', query.isFetching && 'animate-spin')} />
                </Button>
              </div>

              <dl className="grid grid-cols-2 gap-4 border border-border/60 bg-muted/20 p-4 sm:grid-cols-4">
                {[
                  ['Checks', formatNumber(detail.totals?.checks ?? 0)],
                  ['Successful', formatNumber(detail.totals?.ok ?? 0)],
                  ['Errors', formatNumber(detail.totals?.errors ?? 0)],
                  ['Cached', formatNumber(detail.totals?.cached ?? 0)],
                  ['Avg duration', formatDuration(detail.totals?.avg_duration_ms)],
                  ['Servers', formatNumber(detail.byGuild?.length ?? 0)],
                  ['First seen', formatDateTime(detail.first_seen)],
                  ['Last seen', formatDateTime(detail.last_seen)],
                ].map(([term, value]) => (
                  <div key={term} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{term}</dt>
                    <dd className="truncate text-sm font-medium">{value}</dd>
                  </div>
                ))}
              </dl>

              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">Display name override</h3>
                  <p className="text-xs text-muted-foreground">
                    Edits the name stored in the RenderBot audit database. Clear the field to reset it.
                  </p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[220px] flex-1 space-y-1">
                    <label htmlFor="renderbot-user-name" className="text-xs text-muted-foreground">
                      Display name (max 80 characters)
                    </label>
                    <Input
                      id="renderbot-user-name"
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      maxLength={80}
                      placeholder={detail.username ?? detail.id}
                    />
                  </div>
                  <Button
                    size="sm"
                    onClick={() => saveName.mutate()}
                    disabled={
                      saveName.isPending ||
                      displayName.trim() === (detail.display_name ?? '').trim()
                    }
                  >
                    {saveName.isPending ? 'Saving...' : 'Save name'}
                  </Button>
                </div>
              </section>

              <div className="grid gap-6 sm:grid-cols-2">
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">By server</h3>
                  {(detail.byGuild ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">No server activity.</p>
                  ) : (
                    <div className="border border-border/60">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Server</TableHead>
                            <TableHead className="text-right">Checks</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detail.byGuild.map((row) => (
                            <TableRow key={row.guild_id}>
                              <TableCell>
                                <div className="text-sm">{row.name}</div>
                                <div className="font-mono text-[11px] text-muted-foreground">
                                  {row.guild_id}
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-mono">
                                {formatNumber(row.checks)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </section>

                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">By source</h3>
                  {(detail.bySource ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">No source activity.</p>
                  ) : (
                    <div className="border border-border/60">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Source</TableHead>
                            <TableHead className="text-right">Checks</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detail.bySource.map((row) => (
                            <TableRow key={row.source}>
                              <TableCell className="font-mono text-xs">{row.source}</TableCell>
                              <TableCell className="text-right font-mono">
                                {formatNumber(row.checks)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </section>
              </div>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Recent checks</h3>
                {(detail.checks ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No checks recorded for this user.</p>
                ) : (
                  <div className="border border-border/60">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>When</TableHead>
                          <TableHead>Command</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Cache</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detail.checks.map((check) => (
                          <TableRow key={check.id}>
                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                              {formatDateTime(check.created_at)}
                            </TableCell>
                            <TableCell className="font-mono text-xs">{check.command}</TableCell>
                            <TableCell>
                              <StatusBadge status={check.status} />
                            </TableCell>
                            <TableCell>
                              <CachedBadge cached={check.from_cache} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </section>

              <section className="space-y-2 border border-destructive/40 p-4">
                <h3 className="text-sm font-semibold text-destructive">Danger zone</h3>
                <p className="text-xs text-muted-foreground">
                  Deleting a user removes the person and every check recorded for them. This is permanent.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="border-destructive/50 text-destructive hover:bg-destructive/10"
                  onClick={() => setConfirmDelete(true)}
                >
                  <IconTrash className="mr-1 h-4 w-4" />
                  Delete user and checks
                </Button>
              </section>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${detail?.name ?? 'this user'}?`}
        description={
          detail
            ? `Permanently delete ${detail.name} (${detail.id}) and all ${formatNumber(detail.totals?.checks ?? 0)} recorded check${(detail.totals?.checks ?? 0) === 1 ? '' : 's'} belonging to them. This cannot be undone.`
            : 'Permanently delete this user and all of their checks. This cannot be undone.'
        }
        confirmLabel="Delete user and checks"
        onConfirm={() => deleteUser.mutate()}
      />
    </>
  );
};

export default function RenderBotUsers() {
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('checks');
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const next = searchInput.trim();
    if (next === q) return;
    const timer = window.setTimeout(() => {
      setQ(next);
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, q]);

  const query = useQuery({
    queryKey: ['renderbot', 'users', { limit: PAGE_SIZE, offset, q, sort }],
    queryFn: ({ signal }) =>
      fetchRenderBotUsers({ limit: PAGE_SIZE, offset, q: q || undefined, sort }, signal),
    retry: false,
  });

  const rows = query.data?.rows ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl">Users</h2>
          <p className="text-sm text-muted-foreground">
            Everyone who has used RenderBot, with totals and recent checks.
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

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search user id, username, or display name"
            className="pl-9"
            aria-label="Search users"
          />
        </div>
        <Select
          value={sort}
          onValueChange={(value) => {
            setSort(value);
            setOffset(0);
          }}
        >
          <SelectTrigger className="w-[180px]" aria-label="Sort users">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORTS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {query.isPending ? (
        <Card>
          <CardContent className="p-4">
            <LoadingPanel rows={6} />
          </CardContent>
        </Card>
      ) : query.isError ? (
        <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load users" />
      ) : rows.length === 0 ? (
        <EmptyState
          title={q ? 'No users match that search' : 'No users recorded'}
          description={
            q ? 'Try a different user id, username, or display name.' : 'Users appear here after they use RenderBot.'
          }
          icon={IconUsers}
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Checks</TableHead>
                  <TableHead className="text-right">Servers</TableHead>
                  <TableHead>Last server</TableHead>
                  <TableHead>Last seen</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedId(row.id)}
                  >
                    <TableCell className="max-w-[280px]">
                      <UserIdentity user={row} />
                    </TableCell>
                    <TableCell>
                      <div className="font-mono text-sm">{formatNumber(row.checks)}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {formatNumber(row.ok)} ok / {formatNumber(row.errors)} err /{' '}
                        {formatNumber(row.cached)} cached
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {formatNumber(row.guilds)}
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate text-xs">
                      {row.last_guild_name ?? 'Direct messages'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(row.last_check ?? row.last_seen)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`View ${row.name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedId(row.id);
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
          </CardContent>
        </Card>
      )}

      <UserDetailSheet userId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}
