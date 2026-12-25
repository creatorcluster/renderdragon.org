import { useQuery, useQueryClient, useIsFetching } from '@tanstack/react-query';
import {
  IconChartBar,
  IconDatabase,
  IconHistory,
  IconListCheck,
  IconRefresh,
  IconRobot,
  IconServer,
  IconUsers,
} from '@tabler/icons-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { fetchRenderBotHealth } from '@/lib/renderbotAnalytics';
import { cn } from '@/lib/utils';
import RenderBotActivity from './renderbot/RenderBotActivity';
import RenderBotCaches from './renderbot/RenderBotCaches';
import RenderBotChecks from './renderbot/RenderBotChecks';
import RenderBotOverview from './renderbot/RenderBotOverview';
import RenderBotServers from './renderbot/RenderBotServers';
import RenderBotUsers from './renderbot/RenderBotUsers';
import { formatUptime } from './renderbot/utils';

const HealthIndicator = () => {
  const query = useQuery({
    queryKey: ['renderbot', 'health'],
    queryFn: ({ signal }) => fetchRenderBotHealth(signal),
    retry: false,
    refetchInterval: 60_000,
  });

  if (query.isPending) {
    return (
      <Badge variant="outline" className="gap-1.5 text-muted-foreground">
        <span className="h-2 w-2 rounded-full bg-muted-foreground" />
        Checking connection
      </Badge>
    );
  }

  if (query.isError) {
    return (
      <Badge
        variant="outline"
        className="gap-1.5 border-red-500/40 text-red-400"
        title={query.error instanceof Error ? query.error.message : 'Health check failed'}
      >
        <span className="h-2 w-2 rounded-full bg-red-400" />
        Offline
      </Badge>
    );
  }

  const health = query.data;
  const ok = health.status === 'ok';
  const detail = `${health.service} - up ${formatUptime(health.uptime_seconds)} - audit ${health.audit ? 'ok' : 'unavailable'} - cache ${health.cache ? 'ok' : 'unavailable'} - auth ${health.auth_configured ? 'configured' : 'not configured'}`;

  return (
    <Badge
      variant="outline"
      className={cn(
        'gap-1.5',
        ok ? 'border-green-500/40 text-green-400' : 'border-amber-500/40 text-amber-400',
      )}
      title={detail}
    >
      <span className={cn('h-2 w-2 rounded-full', ok ? 'bg-green-400' : 'bg-amber-400')} />
      {ok ? 'Connected' : 'Degraded'}
      <span className="font-mono text-[11px] font-normal text-muted-foreground">
        {formatUptime(health.uptime_seconds)}
      </span>
    </Badge>
  );
};

export default function RenderBotAdmin() {
  const queryClient = useQueryClient();
  const isFetching = useIsFetching({ queryKey: ['renderbot'] }) > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <IconRobot className="mt-1 h-7 w-7 text-primary" />
          <div>
            <h2 className="text-2xl">
              Render<span className="text-primary">Bot</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Servers, checks, users, and caches from the RenderBot analytics service.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <HealthIndicator />
          <Button
            variant="outline"
            size="sm"
            onClick={() => queryClient.invalidateQueries({ queryKey: ['renderbot'] })}
            disabled={isFetching}
          >
            <IconRefresh className={cn('mr-1 h-4 w-4', isFetching && 'animate-spin')} />
            Refresh all
          </Button>
        </div>
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-3 lg:grid-cols-6">
          <TabsTrigger value="overview" className="gap-2">
            <IconChartBar className="h-4 w-4" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="servers" className="gap-2">
            <IconServer className="h-4 w-4" />
            Servers
          </TabsTrigger>
          <TabsTrigger value="users" className="gap-2">
            <IconUsers className="h-4 w-4" />
            Users
          </TabsTrigger>
          <TabsTrigger value="checks" className="gap-2">
            <IconListCheck className="h-4 w-4" />
            Checks
          </TabsTrigger>
          <TabsTrigger value="caches" className="gap-2">
            <IconDatabase className="h-4 w-4" />
            Caches
          </TabsTrigger>
          <TabsTrigger value="activity" className="gap-2">
            <IconHistory className="h-4 w-4" />
            Activity
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-6">
          <RenderBotOverview />
        </TabsContent>
        <TabsContent value="servers" className="mt-6">
          <RenderBotServers />
        </TabsContent>
        <TabsContent value="users" className="mt-6">
          <RenderBotUsers />
        </TabsContent>
        <TabsContent value="checks" className="mt-6">
          <RenderBotChecks />
        </TabsContent>
        <TabsContent value="caches" className="mt-6">
          <RenderBotCaches />
        </TabsContent>
        <TabsContent value="activity" className="mt-6">
          <RenderBotActivity />
        </TabsContent>
      </Tabs>
    </div>
  );
}
