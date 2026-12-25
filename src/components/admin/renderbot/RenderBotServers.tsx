import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  IconEye,
  IconRefresh,
  IconServer,
  IconTrash,
} from '@tabler/icons-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  deleteRenderBotServerChecks,
  fetchRenderBotServer,
  fetchRenderBotServers,
  renderBotErrorToast,
  updateRenderBotServer,
  type RenderBotGuild,
} from '@/lib/renderbotAnalytics';
import { cn } from '@/lib/utils';
import { ConfirmDialog, EmptyState, ErrorPanel, LoadingPanel, StatusBadge } from './shared';
import { formatDateTime, formatNumber, useInvalidateRenderBot } from './utils';

const GuildIcon = ({ guild }: { guild: RenderBotGuild }) => {
  const [failed, setFailed] = useState(false);
  const src = guild.icon
    ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=64`
    : null;
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        className="h-8 w-8 shrink-0 rounded-full border border-border/60 bg-muted object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-muted">
      <IconServer className="h-4 w-4 text-muted-foreground" />
    </span>
  );
};

const GuildName = ({ guild }: { guild: RenderBotGuild }) => {
  const primary = guild.label || guild.name || `Server ${guild.id}`;
  const secondary =
    guild.label && guild.name ? guild.name : guild.id;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <GuildIcon guild={guild} />
      <div className="min-w-0">
        <div className="truncate font-medium">{primary}</div>
        <div className="truncate font-mono text-[11px] text-muted-foreground">{secondary}</div>
      </div>
    </div>
  );
};

const ServerDetailSheet = ({
  guildId,
  summary,
  onClose,
}: {
  guildId: string | null;
  summary: RenderBotGuild | null;
  onClose: () => void;
}) => {
  const invalidate = useInvalidateRenderBot();
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [hidden, setHidden] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const query = useQuery({
    queryKey: ['renderbot', 'server', guildId],
    queryFn: ({ signal }) => fetchRenderBotServer(guildId as string, signal),
    enabled: guildId !== null,
    retry: false,
  });

  useEffect(() => {
    if (query.data) {
      setLabel(query.data.label ?? '');
      setNotes(query.data.notes ?? '');
      setHidden(query.data.hidden);
    }
  }, [query.data]);

  useEffect(() => {
    if (guildId === null) setConfirmDelete(false);
  }, [guildId]);

  const detail = query.data;
  const displayName = detail?.label || detail?.name || (detail ? `Server ${detail.id}` : '');
  // The detail endpoint replaces the numeric checks count with the recent
  // check rows, so fall back to the list row (or ok + errors) for the total.
  const checksCount = summary?.checks ?? (detail ? detail.ok + detail.errors : 0);

  const save = useMutation({
    mutationFn: () =>
      updateRenderBotServer(guildId as string, {
        label: label.trim() ? label.trim() : null,
        notes: notes.trim() ? notes : null,
        hidden,
      }),
    onSuccess: () => {
      toast.success('Server annotations saved');
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const deleteChecks = useMutation({
    mutationFn: () => deleteRenderBotServerChecks(guildId as string),
    onSuccess: (result) => {
      toast.success(`Deleted ${formatNumber(result.deleted)} checks`);
      setConfirmDelete(false);
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  return (
    <>
      <Sheet
        open={guildId !== null}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader>
            <SheetTitle>{detail ? displayName : 'Server details'}</SheetTitle>
            <SheetDescription className="font-mono text-xs">
              {detail ? detail.id : 'Loading server data...'}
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
              <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load server" />
            </div>
          ) : detail ? (
            <div className="mt-6 space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className={detail.in_discord ? 'border-green-500/40 text-green-400' : 'border-amber-500/40 text-amber-400'}
                >
                  {detail.in_discord ? 'In Discord' : 'Left Discord'}
                </Badge>
                {detail.hidden ? <Badge variant="secondary">Hidden</Badge> : null}
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto h-8 w-8"
                  onClick={() => query.refetch()}
                  aria-label="Refresh server"
                >
                  <IconRefresh className={cn('h-4 w-4', query.isFetching && 'animate-spin')} />
                </Button>
              </div>

              <dl className="grid grid-cols-2 gap-4 border border-border/60 bg-muted/20 p-4 sm:grid-cols-3">
                {[
                  ['Checks', formatNumber(checksCount)],
                  ['Successful', formatNumber(detail.ok)],
                  ['Errors', formatNumber(detail.errors)],
                  ['Cached', formatNumber(detail.cached)],
                  ['Users', formatNumber(detail.users)],
                  ['Members', detail.member_count === null ? '-' : formatNumber(detail.member_count)],
                  ['First check', formatDateTime(detail.first_check)],
                  ['Last check', formatDateTime(detail.last_check)],
                  ['Joined', formatDateTime(detail.joined_at)],
                ].map(([term, value]) => (
                  <div key={term} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{term}</dt>
                    <dd className="truncate text-sm font-medium">{value}</dd>
                  </div>
                ))}
              </dl>

              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">Annotations</h3>
                  <p className="text-xs text-muted-foreground">
                    Admin-only labels and notes. These never change anything in Discord.
                  </p>
                </div>
                <div className="space-y-2">
                  <label htmlFor="renderbot-server-label" className="text-xs font-medium text-muted-foreground">
                    Label (max 120 characters)
                  </label>
                  <Input
                    id="renderbot-server-label"
                    value={label}
                    onChange={(event) => setLabel(event.target.value)}
                    maxLength={120}
                    placeholder={detail.name ?? 'Short display label'}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="renderbot-server-notes" className="text-xs font-medium text-muted-foreground">
                    Notes (max 4000 characters)
                  </label>
                  <Textarea
                    id="renderbot-server-notes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    maxLength={4000}
                    rows={3}
                    placeholder="Context, ownership, or follow-up notes."
                  />
                </div>
                <div className="flex items-center justify-between gap-3 border border-border/60 p-3">
                  <div>
                    <p className="text-sm font-medium">Hide from default lists</p>
                    <p className="text-xs text-muted-foreground">
                      Hidden servers still appear here when "Show hidden" is enabled.
                    </p>
                  </div>
                  <Switch checked={hidden} onCheckedChange={setHidden} aria-label="Hide server" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-destructive/50 text-destructive hover:bg-destructive/10"
                    onClick={() => setConfirmDelete(true)}
                    disabled={checksCount === 0}
                  >
                    <IconTrash className="mr-1 h-4 w-4" />
                    Delete server checks ({formatNumber(checksCount)})
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => save.mutate()}
                    disabled={
                      save.isPending ||
                      (label === (detail.label ?? '') &&
                        notes === (detail.notes ?? '') &&
                        hidden === detail.hidden)
                    }
                  >
                    {save.isPending ? 'Saving...' : 'Save annotations'}
                  </Button>
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Channels</h3>
                {detail.channels.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No recorded checks in this server yet.</p>
                ) : (
                  <div className="border border-border/60">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Channel id</TableHead>
                          <TableHead className="text-right">Checks</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detail.channels.map((channel) => (
                          <TableRow key={channel.channel_id ?? 'unknown'}>
                            <TableCell className="font-mono text-xs">
                              {channel.channel_id ?? 'Unknown'}
                            </TableCell>
                            <TableCell className="text-right font-mono">
                              {formatNumber(channel.checks)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Top users</h3>
                {detail.topUsers.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No users recorded in this server.</p>
                ) : (
                  <div className="border border-border/60">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>User</TableHead>
                          <TableHead className="text-right">Checks</TableHead>
                          <TableHead>Last check</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detail.topUsers.map((user) => (
                          <TableRow key={user.user_id}>
                            <TableCell>
                              <div className="font-medium">{user.name}</div>
                              <div className="font-mono text-[11px] text-muted-foreground">
                                {user.user_id}
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-mono">
                              {formatNumber(user.checks)}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {formatDateTime(user.last_check)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Recent checks</h3>
                {detail.checks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No recorded checks for this server.</p>
                ) : (
                  <div className="border border-border/60">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>When</TableHead>
                          <TableHead>User</TableHead>
                          <TableHead>Command</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {detail.checks.map((check) => (
                          <TableRow key={check.id}>
                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                              {formatDateTime(check.created_at)}
                            </TableCell>
                            <TableCell className="text-xs">
                              {check.user.display_name ?? check.user.username ?? check.user.id}
                            </TableCell>
                            <TableCell className="font-mono text-xs">{check.command}</TableCell>
                            <TableCell>
                              <StatusBadge status={check.status} />
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete checks for ${displayName || 'this server'}?`}
        description={
          detail
            ? `Permanently delete ${formatNumber(checksCount)} recorded check${checksCount === 1 ? '' : 's'} for ${displayName} (${detail.id}). The server entry stays and this cannot be undone.`
            : 'Permanently delete this server\'s recorded checks. This cannot be undone.'
        }
        confirmLabel="Delete checks"
        onConfirm={() => deleteChecks.mutate()}
      />
    </>
  );
};

export default function RenderBotServers() {
  const [showHidden, setShowHidden] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['renderbot', 'servers'],
    queryFn: ({ signal }) => fetchRenderBotServers(true, signal),
    retry: false,
  });

  const guilds = useMemo(() => {
    const rows = query.data?.guilds ?? [];
    return showHidden ? rows : rows.filter((guild) => !guild.hidden);
  }, [query.data, showHidden]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl">Servers</h2>
          <p className="text-sm text-muted-foreground">
            Every Discord server RenderBot has joined, merged with recorded audit history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <Switch checked={showHidden} onCheckedChange={setShowHidden} aria-label="Show hidden servers" />
            Show hidden
          </label>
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

      {query.data ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{formatNumber(query.data.count)} total servers</span>
          <span>{formatNumber(query.data.inDiscord)} in Discord</span>
          <span>
            Snapshot updated {query.data.updatedAt ? formatDateTime(query.data.updatedAt) : 'never'}
          </span>
        </div>
      ) : null}

      {query.isPending ? (
        <Card>
          <CardContent className="p-4">
            <LoadingPanel rows={5} />
          </CardContent>
        </Card>
      ) : query.isError ? (
        <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load servers" />
      ) : guilds.length === 0 ? (
        <EmptyState
          title={showHidden ? 'No servers found' : 'No visible servers'}
          description={
            showHidden
              ? 'RenderBot is not in any server with recorded history yet.'
              : 'All servers are hidden. Turn on "Show hidden" to see them.'
          }
          icon={IconServer}
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Server</TableHead>
                  <TableHead className="text-right">Members</TableHead>
                  <TableHead>Presence</TableHead>
                  <TableHead>Checks</TableHead>
                  <TableHead className="text-right">Users</TableHead>
                  <TableHead>Last check</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {guilds.map((guild) => (
                  <TableRow
                    key={guild.id}
                    className={cn('cursor-pointer', guild.hidden && 'opacity-70')}
                    onClick={() => setSelectedId(guild.id)}
                  >
                    <TableCell className="max-w-[280px]">
                      <GuildName guild={guild} />
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {guild.member_count === null ? '-' : formatNumber(guild.member_count)}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className={
                            guild.in_discord
                              ? 'border-green-500/40 text-green-400'
                              : 'border-amber-500/40 text-amber-400'
                          }
                        >
                          {guild.in_discord ? 'In Discord' : 'Left Discord'}
                        </Badge>
                        {guild.hidden ? <Badge variant="secondary">Hidden</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-mono text-sm">{formatNumber(guild.checks)}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {formatNumber(guild.ok)} ok / {formatNumber(guild.errors)} err /{' '}
                        {formatNumber(guild.cached)} cached
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs">
                      {formatNumber(guild.users)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(guild.last_check)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`View ${guild.label || guild.name || guild.id}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedId(guild.id);
                        }}
                      >
                        <IconEye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <ServerDetailSheet
        guildId={selectedId}
        summary={query.data?.guilds.find((guild) => guild.id === selectedId) ?? null}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
