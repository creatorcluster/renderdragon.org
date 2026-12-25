import { supabase } from '@/integrations/supabase/client';

const DEFAULT_RENDERBOT_ANALYTICS_URL = 'https://botanalytics.codersoft.xyz';
const configuredRenderBotUrl = (
  import.meta.env.VITE_RENDERBOT_ANALYTICS_URL ?? DEFAULT_RENDERBOT_ANALYTICS_URL
)
  .trim()
  .replace(/\/+$/, '');
// Admin Supabase access tokens are attached to these requests, so only allow
// HTTPS endpoints (plus loopback HTTP for local development).
export const RENDERBOT_ANALYTICS_URL =
  configuredRenderBotUrl.startsWith('https://') ||
  /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(configuredRenderBotUrl)
    ? configuredRenderBotUrl
    : DEFAULT_RENDERBOT_ANALYTICS_URL;

export class RenderBotApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'RenderBotApiError';
    this.status = status;
    this.code = code;
  }
}

export const isRenderBotAuthError = (error: unknown): boolean =>
  error instanceof RenderBotApiError && (error.status === 401 || error.status === 403);

export const renderBotErrorMessage = (error: unknown): string => {
  if (error instanceof RenderBotApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
};

export const renderBotErrorToast = (error: unknown): string =>
  isRenderBotAuthError(error) ? 'Sign in as an admin to view RenderBot data' : renderBotErrorMessage(error);

type QueryValue = string | number | boolean | null | undefined;

const queryString = (params: Record<string, QueryValue>): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

const getAccessToken = async (): Promise<string> => {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw new RenderBotApiError(401, 'unauthorized', error.message);
  }
  const token = data.session?.access_token;
  if (!token) {
    throw new RenderBotApiError(401, 'unauthorized', 'No active admin session.');
  }
  return token;
};

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = options;
  const headers: Record<string, string> = {};
  if (auth) headers.Authorization = `Bearer ${await getAccessToken()}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${RENDERBOT_ANALYTICS_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new RenderBotApiError(0, 'network_error', 'Could not reach the RenderBot analytics service.');
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    const code = typeof record.error === 'string' ? record.error : `http_${response.status}`;
    const message =
      typeof record.message === 'string'
        ? record.message
        : `Request failed with status ${response.status}.`;
    throw new RenderBotApiError(response.status, code, message);
  }

  return payload as T;
}

// ---- types ---------------------------------------------------------------

export interface RenderBotHealth {
  status: string;
  service: string;
  uptime_seconds: number;
  audit: boolean;
  cache: boolean;
  auth_configured: boolean;
  token_configured: boolean;
}

export interface RenderBotGuild {
  id: string;
  name: string | null;
  icon: string | null;
  member_count: number | null;
  joined_at: string | null;
  checks: number;
  ok: number;
  errors: number;
  cached: number;
  users: number;
  first_check: string | null;
  last_check: string | null;
  label: string | null;
  notes: string | null;
  hidden: boolean;
  in_discord: boolean;
  last_snapshot_at: string | null;
}

export interface RenderBotServerList {
  updatedAt: string | null;
  count: number;
  inDiscord: number;
  guilds: RenderBotGuild[];
}

export interface RenderBotServerDetail extends Omit<RenderBotGuild, 'checks'> {
  channels: { channel_id: string | null; checks: number }[];
  topUsers: {
    user_id: string;
    name: string;
    avatar_url: string | null;
    checks: number;
    last_check: string | null;
  }[];
  checks: RenderBotCheck[];
}

export interface RenderBotCheck {
  id: number;
  created_at: string;
  user: {
    id: string;
    username: string | null;
    display_name: string | null;
    avatar_url: string | null;
  };
  guild: { id: string; name: string | null } | null;
  channel_id: string | null;
  command: string;
  source: string | null;
  request: string | null;
  status: string;
  from_cache: boolean | null;
  duration_ms: number | null;
  error: string | null;
  answer_preview: string | null;
  note: string | null;
}

export interface RenderBotCheckDetail {
  id: number;
  created_at: string;
  user: {
    id: string;
    username: string | null;
    display_name: string | null;
    avatar_url: string | null;
  };
  guild: { id: string; name: string | null } | null;
  channel_id: string | null;
  command: string;
  source: string | null;
  request: string | null;
  status: string;
  from_cache: boolean | null;
  duration_ms: number | null;
  error: string | null;
  note: string | null;
  answer: unknown;
}

export interface RenderBotUserRow {
  id: string;
  username: string | null;
  display_name: string | null;
  name: string;
  avatar_url: string | null;
  first_seen: string | null;
  last_seen: string | null;
  checks: number;
  ok: number;
  errors: number;
  cached: number;
  guilds: number;
  last_guild_name: string | null;
  last_check: string | null;
}

export interface RenderBotUserList {
  total: number;
  limit: number;
  offset: number;
  rows: RenderBotUserRow[];
}

export interface RenderBotUserDetail {
  id: string;
  username: string | null;
  display_name: string | null;
  name: string;
  avatar_url: string | null;
  first_seen: string | null;
  last_seen: string | null;
  totals: {
    checks: number;
    ok: number | null;
    errors: number | null;
    cached: number | null;
    first_check: string | null;
    last_check: string | null;
    avg_duration_ms: number | null;
  };
  byGuild: { name: string; guild_id: string; checks: number }[];
  bySource: { source: string; checks: number }[];
  checks: RenderBotCheck[];
}

export interface RenderBotCacheStats {
  available: boolean;
  path: string | null;
  total: number;
  live: number;
  expired: number;
  bytes?: number;
  oldest?: string | null;
  newest?: string | null;
  bySource?: { source: string; total: number }[];
  error?: string;
}

export interface RenderBotCacheEntry {
  key: string;
  kind: string | null;
  version: string | null;
  source: string | null;
  resource_id: string | null;
  prompt_version: string | null;
  model_chain: string | null;
  created_at: string;
  expires_at: string;
  expired: boolean;
  bytes: number;
  status: string | null;
  summary: string | null;
  verdicts?: { video: string | null; social: string | null; reality: string | null } | null;
  model?: string | null;
}

export interface RenderBotCacheList {
  stats: RenderBotCacheStats;
  available: boolean;
  path: string | null;
  total: number;
  limit?: number;
  offset?: number;
  rows: RenderBotCacheEntry[];
}

export interface RenderBotCacheEntryDetail extends RenderBotCacheEntry {
  value: unknown;
}

export interface RenderBotImageCacheStats {
  available: boolean;
  path?: string | null;
  total: number;
  flags?: number;
  pendingFlags?: number;
  error?: string;
}

export interface RenderBotImageCacheRow {
  image_hash: string;
  created_at: string | null;
  verdict: string | null;
  confidence: number | null;
  source: string | null;
  generator: string | null;
  ai_generated: boolean | number | null;
  bytes: number | null;
}

export interface RenderBotImageCacheList {
  stats: RenderBotImageCacheStats;
  available: boolean;
  total: number;
  limit: number;
  offset: number;
  rows: RenderBotImageCacheRow[];
}

export interface RenderBotAction {
  id: number;
  created_at: string;
  actor: string | null;
  action: string;
  target: string | null;
  detail: string | null;
}

export interface RenderBotActionList {
  total: number;
  limit: number;
  offset: number;
  rows: RenderBotAction[];
}

export interface RenderBotOverview {
  generated_at: string;
  totals: {
    total: number;
    ok: number | null;
    errors: number | null;
    cached: number | null;
    users: number;
    guilds: number;
    guilds_with_checks: number;
    last_day: number | null;
    last_week: number | null;
    avg_duration_ms: number | null;
  };
  bySource: { source: string; total: number; ok: number | null; errors: number | null; cached: number | null }[];
  byCommand: { command: string; total: number }[];
  byDay: { day: string; total: number; ok: number | null; errors: number | null; cached: number | null }[];
  guilds: RenderBotGuild[];
  topUsers: RenderBotUserRow[];
  cache: RenderBotCacheStats;
  imageCache: RenderBotImageCacheStats;
  guildSnapshot: { updatedAt: string | null; count: number };
  cacheDatabase: { path: string | null; available: boolean };
}

export interface RenderBotChecksParams {
  limit?: number;
  offset?: number;
  sort?: string;
  dir?: string;
  user_id?: string;
  guild_id?: string;
  status?: string;
  source?: string;
  q?: string;
  from?: string;
  to?: string;
  cache?: boolean | null;
}

export interface RenderBotUsersParams {
  limit?: number;
  offset?: number;
  q?: string;
  sort?: string;
}

export interface RenderBotCacheParams {
  limit?: number;
  offset?: number;
  q?: string;
  source?: string;
  state?: string;
  sort?: string;
  dir?: string;
}

// ---- endpoints -----------------------------------------------------------

export const fetchRenderBotHealth = (signal?: AbortSignal) =>
  request<RenderBotHealth>('/api/health', { auth: false, signal });

export const fetchRenderBotOverview = (signal?: AbortSignal) =>
  request<RenderBotOverview>('/api/overview', { signal });

export const fetchRenderBotServers = (includeHidden = true, signal?: AbortSignal) =>
  request<RenderBotServerList>(
    `/api/servers${queryString({ include_hidden: includeHidden ? 'true' : null })}`,
    { signal },
  );

export const fetchRenderBotServer = (id: string, signal?: AbortSignal) =>
  request<RenderBotServerDetail>(`/api/servers/${encodeURIComponent(id)}`, { signal });

export const updateRenderBotServer = (
  id: string,
  body: { label?: string | null; notes?: string | null; hidden?: boolean },
) =>
  request<RenderBotServerDetail>(`/api/servers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });

export const deleteRenderBotServerChecks = (id: string) =>
  request<{ guild_id: string; deleted: number }>(`/api/servers/${encodeURIComponent(id)}/checks`, {
    method: 'DELETE',
  });

export const fetchRenderBotUsers = (params: RenderBotUsersParams = {}, signal?: AbortSignal) =>
  request<RenderBotUserList>(`/api/users${queryString({ ...params })}`, { signal });

export const fetchRenderBotUser = (id: string, signal?: AbortSignal) =>
  request<RenderBotUserDetail>(`/api/users/${encodeURIComponent(id)}`, { signal });

export const updateRenderBotUser = (id: string, body: { display_name: string | null }) =>
  request<RenderBotUserDetail>(`/api/users/${encodeURIComponent(id)}`, { method: 'PATCH', body });

export const deleteRenderBotUser = (id: string) =>
  request<{ user_id: string; requests_deleted: number; users_deleted: number }>(
    `/api/users/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );

export const fetchRenderBotChecks = (params: RenderBotChecksParams = {}, signal?: AbortSignal) =>
  request<{ total: number; limit: number; offset: number; rows: RenderBotCheck[] }>(
    `/api/checks${queryString({ ...params })}`,
    { signal },
  );

export const fetchRenderBotCheck = (id: number, signal?: AbortSignal) =>
  request<RenderBotCheckDetail>(`/api/checks/${id}`, { signal });

export const updateRenderBotCheck = (id: number, body: { note: string | null }) =>
  request<RenderBotCheckDetail>(`/api/checks/${id}`, { method: 'PATCH', body });

export const deleteRenderBotCheck = (id: number) =>
  request<{ id: number; deleted: number }>(`/api/checks/${id}`, { method: 'DELETE' });

export const deleteRenderBotChecks = (ids: number[]) =>
  request<{ deleted: number; requested: number }>('/api/checks/delete', {
    method: 'POST',
    body: { ids },
  });

export const fetchRenderBotCache = (params: RenderBotCacheParams = {}, signal?: AbortSignal) =>
  request<RenderBotCacheList>(`/api/cache${queryString({ ...params })}`, { signal });

export const fetchRenderBotCacheEntry = (key: string, signal?: AbortSignal) =>
  request<RenderBotCacheEntryDetail>(`/api/cache/${encodeURIComponent(key)}`, { signal });

export const deleteRenderBotCacheEntry = (key: string) =>
  request<{ key: string; deleted: number }>(`/api/cache/${encodeURIComponent(key)}`, {
    method: 'DELETE',
  });

export const purgeRenderBotExpiredCache = () =>
  request<{ deleted: number }>('/api/cache', { method: 'DELETE' });

export const purgeRenderBotAllCache = () =>
  request<{ deleted: number }>('/api/cache?all=true', { method: 'DELETE' });

export const fetchRenderBotImageCache = (
  params: { limit?: number; offset?: number } = {},
  signal?: AbortSignal,
) => request<RenderBotImageCacheList>(`/api/image-cache${queryString({ ...params })}`, { signal });

export const deleteRenderBotImageCacheEntry = (hash: string) =>
  request<{ image_hash: string; deleted: number }>(
    `/api/image-cache/${encodeURIComponent(hash)}`,
    { method: 'DELETE' },
  );

export const fetchRenderBotActions = (
  params: { limit?: number; offset?: number } = {},
  signal?: AbortSignal,
) => request<RenderBotActionList>(`/api/actions${queryString({ ...params })}`, { signal });
