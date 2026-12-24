import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import {
  IconAlertTriangle,
  IconCheck,
  IconClock,
  IconDatabase,
  IconHistory,
  IconPhoto,
  IconRefresh,
  IconRobot,
  IconServer,
  IconUsers,
} from '@tabler/icons-react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  fetchRenderBotOverview,
  type RenderBotOverview as RenderBotOverviewData,
} from '@/lib/renderbotAnalytics';
import { cn } from '@/lib/utils';
import { EmptyState, ErrorPanel, LoadingPanel } from './shared';
import { formatBytes, formatDateTime, formatDuration, formatNumber } from './utils';

const dayConfig = {
  ok: { label: 'OK', color: 'hsl(var(--chart-2))' },
  errors: { label: 'Errors', color: 'hsl(var(--destructive))' },
} satisfies ChartConfig;

const StatCard = ({
  label,
  value,
  hint,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: typeof IconRobot;
  accent?: string;
}) => (
  <Card>
    <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
      <CardDescription>{label}</CardDescription>
      <Icon className={cn('size-5 text-muted-foreground', accent)} />
    </CardHeader>
    <CardContent>
      <div className="font-mono text-2xl font-semibold sm:text-3xl">{value}</div>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </CardContent>
  </Card>
);

const OverviewSkeleton = () => (
  <div className="space-y-6">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, index) => (
        <Skeleton key={index} className="h-[118px]" />
      ))}
    </div>
    <Skeleton className="h-[320px]" />
    <div className="grid gap-6 lg:grid-cols-2">
      <Skeleton className="h-[260px]" />
      <Skeleton className="h-[260px]" />
    </div>
  </div>
);

const OverviewContent = ({ data }: { data: RenderBotOverviewData }) => {
  const { totals } = data;
  const days = useMemo(
    () =>
      [...(data.byDay ?? [])]
        .sort((a, b) => a.day.localeCompare(b.day))
        .map((point) => {
          let label = point.day;
          try {
            label = format(parseISO(point.day), 'MMM d');
          } catch {
            /* keep raw day */
          }
          return {
            day: point.day,
            label,
            total: point.total,
            ok: point.ok ?? 0,
            errors: point.errors ?? 0,
            cached: point.cached ?? 0,
          };
        }),
    [data.byDay],
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total checks"
          value={formatNumber(totals.total)}
          hint={`${formatNumber(totals.last_day ?? 0)} in the last 24h, ${formatNumber(totals.last_week ?? 0)} in 7 days`}
          icon={IconHistory}
          accent="text-chart-1"
        />
        <StatCard
          label="Successful"
          value={formatNumber(totals.ok ?? 0)}
          hint={
            totals.total
              ? `${Math.round((((totals.ok ?? 0) / totals.total) * 100))}% of all checks`
              : undefined
          }
          icon={IconCheck}
          accent="text-chart-4"
        />
        <StatCard
          label="Errors"
          value={formatNumber(totals.errors ?? 0)}
          hint={
            totals.total
              ? `${Math.round((((totals.errors ?? 0) / totals.total) * 100))}% of all checks`
              : undefined
          }
          icon={IconAlertTriangle}
          accent="text-destructive"
        />
        <StatCard
          label="Served from cache"
          value={formatNumber(totals.cached ?? 0)}
          hint={
            totals.total
              ? `${Math.round((((totals.cached ?? 0) / totals.total) * 100))}% hit rate`
              : undefined
          }
          icon={IconDatabase}
          accent="text-chart-3"
        />
        <StatCard
          label="Users"
          value={formatNumber(totals.users)}
          hint={`${formatNumber(data.topUsers?.length ?? 0)} recent shown below`}
          icon={IconUsers}
          accent="text-chart-2"
        />
        <StatCard
          label="Servers"
          value={formatNumber(totals.guilds)}
          hint={`${formatNumber(totals.guilds_with_checks)} with recorded checks`}
          icon={IconServer}
          accent="text-chart-5"
        />
        <StatCard
          label="Avg duration"
          value={formatDuration(totals.avg_duration_ms)}
          hint="Average duration of successful checks"
          icon={IconClock}
          accent="text-chart-1"
        />
        <StatCard
          label="Guild snapshot"
          value={formatNumber(data.guildSnapshot?.count ?? 0)}
          hint={`Updated ${data.guildSnapshot?.updatedAt ? formatDateTime(data.guildSnapshot.updatedAt) : 'never'}`}
          icon={IconRobot}
          accent="text-chart-3"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Checks per day</CardTitle>
          <CardDescription>Last 60 days of recorded checks, split by outcome</CardDescription>
        </CardHeader>
        <CardContent>
          {days.length === 0 ? (
            <EmptyState
              title="No checks recorded yet"
              description="Once RenderBot records checks, daily activity will appear here."
              icon={IconHistory}
            />
          ) : (
            <ChartContainer config={dayConfig} className="aspect-auto h-[300px] w-full">
              <BarChart data={days} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36} />
                <ChartTooltip content={<ChartTooltipContent indicator="dot" />} />
                <Bar dataKey="ok" stackId="checks" fill="var(--color-ok)" animationDuration={800} />
                <Bar
                  dataKey="errors"
                  stackId="checks"
                  fill="var(--color-errors)"
                  radius={[3, 3, 0, 0]}
                  animationDuration={800}
                />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>By source</CardTitle>
            <CardDescription>Where checks came from</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {(data.bySource ?? []).length === 0 ? (
              <div className="p-6">
                <EmptyState title="No source data" icon={IconDatabase} />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Source</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">OK</TableHead>
                    <TableHead className="text-right">Errors</TableHead>
                    <TableHead className="text-right">Cached</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.bySource.map((row) => (
                    <TableRow key={row.source}>
                      <TableCell className="font-mono text-xs">{row.source}</TableCell>
                      <TableCell className="text-right font-mono">{formatNumber(row.total)}</TableCell>
                      <TableCell className="text-right font-mono text-green-400">
                        {formatNumber(row.ok ?? 0)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-red-400">
                        {formatNumber(row.errors ?? 0)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sky-400">
                        {formatNumber(row.cached ?? 0)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>By command</CardTitle>
            <CardDescription>Most used commands</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {(data.byCommand ?? []).length === 0 ? (
              <div className="p-6">
                <EmptyState title="No command data" icon={IconRobot} />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Command</TableHead>
                    <TableHead className="text-right">Checks</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.byCommand.map((row) => (
                    <TableRow key={row.command}>
                      <TableCell className="font-mono text-xs">{row.command}</TableCell>
                      <TableCell className="text-right font-mono">
                        {formatNumber(row.total)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              Research cache
              <Badge variant="outline" className={data.cache?.available ? 'text-green-400' : 'text-red-400'}>
                {data.cache?.available ? 'Available' : 'Unavailable'}
              </Badge>
            </CardTitle>
            <CardDescription className="break-all font-mono text-xs">
              {data.cache?.path ?? 'No cache file configured'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-xs text-muted-foreground">Total entries</p>
                <p className="font-mono">{formatNumber(data.cache?.total)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Live / expired</p>
                <p className="font-mono">
                  {formatNumber(data.cache?.live)} / {formatNumber(data.cache?.expired)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Size</p>
                <p className="font-mono">{formatBytes(data.cache?.bytes)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Database</p>
                <p className="font-mono">{data.cacheDatabase?.available ? 'Available' : 'Unavailable'}</p>
              </div>
            </div>
            {(data.cache?.bySource ?? []).length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {(data.cache?.bySource ?? []).map((row) => (
                  <Badge key={row.source} variant="secondary" className="font-mono text-[11px]">
                    {row.source}: {row.total}
                  </Badge>
                ))}
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Oldest {formatDateTime(data.cache?.oldest)} / newest {formatDateTime(data.cache?.newest)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              Image verdict cache
              <Badge
                variant="outline"
                className={data.imageCache?.available ? 'text-green-400' : 'text-red-400'}
              >
                {data.imageCache?.available ? 'Available' : 'Unavailable'}
              </Badge>
            </CardTitle>
            <CardDescription className="break-all font-mono text-xs">
              {data.imageCache?.path ?? 'No image cache file configured'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="text-xs text-muted-foreground">Entries</p>
                <p className="font-mono">{formatNumber(data.imageCache?.total)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Flags</p>
                <p className="font-mono">{formatNumber(data.imageCache?.flags)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Pending flags</p>
                <p className="font-mono">{formatNumber(data.imageCache?.pendingFlags)}</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Manage image verdict entries from the Caches section.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top users</CardTitle>
            <CardDescription>Most active people across all servers</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {(data.topUsers ?? []).length === 0 ? (
              <div className="p-6">
                <EmptyState title="No users yet" icon={IconUsers} />
              </div>
            ) : (
              <ol className="divide-y divide-border/50">
                {data.topUsers.map((row, index) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="w-5 font-mono text-xs text-muted-foreground">{index + 1}</span>
                      <span className="truncate">{row.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      {formatNumber(row.checks)} checks
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <IconPhoto className="h-3.5 w-3.5" />
        Overview generated {formatDateTime(data.generated_at)}. Figures reflect the audit database at request time.
      </p>
    </div>
  );
};

export default function RenderBotOverview() {
  const query = useQuery({
    queryKey: ['renderbot', 'overview'],
    queryFn: ({ signal }) => fetchRenderBotOverview(signal),
    retry: false,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-2xl">Overview</h2>
          <p className="text-sm text-muted-foreground">
            Totals, daily activity, sources, commands, and cache health across RenderBot.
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

      {query.isPending ? (
        <OverviewSkeleton />
      ) : query.isError ? (
        <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load overview" />
      ) : query.data ? (
        <OverviewContent data={query.data} />
      ) : (
        <LoadingPanel />
      )}
    </div>
  );
}
