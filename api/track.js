import { createClient } from '@supabase/supabase-js';
import { HttpError, corsHeaders, getHeader, jsonResponse, readJsonBody } from './_security/http.js';
import { authorizeApiRequest, resolveSupabaseEnv } from './_security/supabase.js';

const MAX_PATH = 512;
const MAX_REFERRER = 1024;
const MAX_USER_AGENT = 512;
const SESSION_WINDOW_SECONDS = 30 * 60;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOT_RE = /bot|crawl|spider|slurp|bingpreview|headless|lighthouse|pingdom|uptime|monitor|facebookexternalhit|whatsapp|telegram|discordbot|preview/i;

export function validateTrackPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new HttpError(400, 'Invalid analytics event');
  }
  const { browserId, sessionId, path, referrer } = payload;
  if (typeof browserId !== 'string' || !UUID_RE.test(browserId) ||
    typeof sessionId !== 'string' || !UUID_RE.test(sessionId)) {
    throw new HttpError(400, 'Invalid browser or session identifier');
  }
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') ||
    path.includes('\\') || path.length > MAX_PATH || /[\u0000-\u001f\u007f]/.test(path)) {
    throw new HttpError(400, 'Invalid analytics path');
  }

  let safeReferrer = null;
  if (referrer !== null && referrer !== undefined && referrer !== '') {
    if (typeof referrer !== 'string' || referrer.length > MAX_REFERRER) {
      throw new HttpError(400, 'Invalid analytics referrer');
    }
    try {
      const parsed = new URL(referrer);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new Error('unsafe referrer');
      }
      safeReferrer = parsed.toString();
    } catch {
      throw new HttpError(400, 'Invalid analytics referrer');
    }
  }

  return { browserId, sessionId, path, referrer: safeReferrer };
}

export function createHandler(deps = {}) {
  return async function handler(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }
    if (request.method !== 'POST') {
      return jsonResponse(request, { error: 'Method not allowed' }, 405);
    }

    const userAgent = getHeader(request, 'user-agent') || '';
    if (!userAgent || BOT_RE.test(userAgent)) {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    try {
      const payload = validateTrackPayload(await readJsonBody(request, 4096));
      const authorize = deps.authorizeApiRequest ?? authorizeApiRequest;
      const auth = await authorize(request, {
        namespace: 'analytics-track',
        dailyLimit: 1000,
        ipLimitPerMinute: 120,
      }, deps);
      if (auth.response) return auth.response;

      const env = deps.env ?? process.env;
      const config = resolveSupabaseEnv(env);
      const createClientImpl = deps.createClientImpl ?? createClient;
      const admin = deps.adminClient ?? createClientImpl(config.url, config.serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error } = await admin.rpc('analytics_track', {
        p_visitor_key: `u:${auth.user.id}`,
        p_browser_id: payload.browserId,
        p_user_id: auth.user.id,
        p_session_id: payload.sessionId,
        p_path: payload.path,
        p_referrer: payload.referrer,
        p_country: getHeader(request, 'x-vercel-ip-country') || null,
        p_user_agent: userAgent.slice(0, MAX_USER_AGENT),
        p_session_window_seconds: SESSION_WINDOW_SECONDS,
      });
      if (error) {
        console.error('[track] rpc error:', error.message);
        return jsonResponse(request, { error: 'Unable to record analytics' }, 503);
      }

      return new Response(null, {
        status: 204,
        headers: { ...corsHeaders(request), 'Cache-Control': 'no-store' },
      });
    } catch (error) {
      if (error instanceof HttpError) {
        return jsonResponse(request, { error: error.message }, error.status);
      }
      console.error('[track] unexpected error:', error instanceof Error ? error.message : error);
      return jsonResponse(request, { error: 'Unable to record analytics' }, 503);
    }
  };
}

export const handler = createHandler();
export default { fetch: handler };
