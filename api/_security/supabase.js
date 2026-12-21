import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { getClientIp, getHeader, jsonResponse } from './http.js';
import { checkMemoryRateLimit } from './rateLimit.js';

export function resolveSupabaseEnv(env = process.env) {
  return {
    url: env.SUPABASE_URL || env.VITE_SUPABASE_URL || '',
    anonKey: env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || '',
    serviceRoleKey: env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_SECRET || '',
  };
}

export async function resolveBearerAuth(request, deps = {}) {
  const env = deps.env ?? process.env;
  const createClientImpl = deps.createClientImpl ?? createClient;
  const header = getHeader(request, 'authorization') || '';
  if (!header) return { status: 'none', user: null };
  if (!header.toLowerCase().startsWith('bearer ')) return { status: 'invalid', user: null };

  const token = header.slice(7).trim();
  const config = resolveSupabaseEnv(env);
  if (!token) return { status: 'invalid', user: null };
  if (!config.url || !config.anonKey) return { status: 'error', user: null };

  try {
    const client = createClientImpl(config.url, config.anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await client.auth.getUser();
    if (error || !data?.user) return { status: 'invalid', user: null };
    return { status: 'ok', user: data.user, config };
  } catch {
    return { status: 'invalid', user: null };
  }
}

function hashIdentifier(value, env) {
  const salt = env.API_RATE_LIMIT_SALT || env.LOONEY_RATE_LIMIT_SALT || 'renderdragon-api-rate-limit';
  return createHash('sha256').update(`${salt}:${value}`).digest('hex');
}

export async function consumeDailyLimit(request, options, deps = {}) {
  const env = deps.env ?? process.env;
  const createClientImpl = deps.createClientImpl ?? createClient;
  const config = resolveSupabaseEnv(env);
  if (!config.url || !config.serviceRoleKey) throw new Error('Rate-limit storage is not configured');

  const buckets = [];
  if (options.userId) {
    buckets.push({
      type: 'account',
      hash: hashIdentifier(`${options.namespace}:account:${options.userId}`, env),
      user_id: options.userId,
    });
  }
  if (options.capability) {
    buckets.push({
      type: 'browser',
      hash: hashIdentifier(`${options.namespace}:capability:${options.capability}`, env),
    });
  }
  const ip = getClientIp(request);
  if (options.includeIp !== false && ip) {
    buckets.push({ type: 'ip', hash: hashIdentifier(`${options.namespace}:ip:${ip}`, env) });
  }
  if (buckets.length === 0) throw new Error('No verified rate-limit identity is available');

  const admin = deps.adminClient ?? createClientImpl(config.url, config.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await admin.rpc('consume_looney_check_rate_limit', {
    p_buckets: buckets,
    p_limit: options.limit,
    p_consume: true,
  });
  if (error) throw new Error('Rate-limit storage failed');
  const result = Array.isArray(data) ? data[0] : data;
  if (!result) throw new Error('Rate-limit storage returned no decision');
  return {
    allowed: result.allowed === true,
    retryAfter: Number(result.retry_after_seconds || 86400),
  };
}

/** Require a verified user, a fast per-IP limit, and a durable daily account quota. */
export async function authorizeApiRequest(request, options, deps = {}) {
  const respond = (body, status, headers = {}) => jsonResponse(request, body, status, {
    'Access-Control-Allow-Methods': options.corsMethods || 'POST, OPTIONS',
    'Access-Control-Allow-Headers': options.corsAllowedHeaders || 'Content-Type, Authorization',
    ...headers,
  });
  const auth = await resolveBearerAuth(request, deps);
  if (auth.status === 'none' || auth.status === 'invalid') {
    return { response: respond({ error: 'A valid signed-in session is required' }, 401) };
  }
  if (auth.status === 'error') {
    return { response: respond({ error: 'Server configuration error' }, 503) };
  }
  if (!auth.config.serviceRoleKey) {
    return { response: respond({ error: 'Server configuration error' }, 503) };
  }

  const ip = getClientIp(request);
  if (!ip) {
    return { response: respond({ error: 'Unable to verify the request identity' }, 503) };
  }
  const fastLimit = checkMemoryRateLimit(
    `${options.namespace}:ip:${ip}`,
    options.ipLimitPerMinute,
    60000,
    deps.now ?? Date.now(),
  );
  if (!fastLimit.allowed) {
    return {
      response: respond(
        { error: 'Too many requests. Please try again shortly.', retry_after_seconds: fastLimit.retryAfter },
        429,
        { 'Retry-After': String(fastLimit.retryAfter) },
      ),
    };
  }

  try {
    const quota = await consumeDailyLimit(request, {
      namespace: options.namespace,
      limit: options.dailyLimit,
      userId: auth.user.id,
      includeIp: false,
    }, deps);
    if (!quota.allowed) {
      return {
        response: respond(
          { error: 'Daily limit reached.', retry_after_seconds: quota.retryAfter },
          429,
          { 'Retry-After': String(quota.retryAfter) },
        ),
      };
    }
  } catch (error) {
    console.error(`${options.namespace} rate-limit error:`, error instanceof Error ? error.message : error);
    return { response: respond({ error: 'Unable to verify the request quota' }, 503) };
  }

  return { user: auth.user };
}
