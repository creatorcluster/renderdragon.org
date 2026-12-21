import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import {
  HttpError,
  corsHeaders as securityCorsHeaders,
  getClientIp,
  getHeader,
  jsonResponse as securityJsonResponse,
  readJsonBody,
} from './_security/http.js';
import { checkMemoryRateLimit } from './_security/rateLimit.js';
import { consumeDailyLimit } from './_security/supabase.js';
import { normalizeLooneyFileUrl } from './_security/urlPolicy.js';
import {
  getJobCapabilitySecret,
  mintJobCapability,
  verifyJobCapability,
} from './_security/jobCapability.js';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const DEFAULT_LOONEY_URL = 'https://looney.codersoft.xyz/check';
const DAILY_CHECK_LIMIT = 5;
const INVOCATION_BUDGET_MS = 50000;
const JOB_TOKEN_HEADER = 'x-looney-job-token';

export const config = {
  api: {
    bodyParser: false,
    sizeLimit: '52mb',
  },
  maxDuration: 60,
};

class ValidationError extends Error {}

function corsHeaders(request) {
  return securityCorsHeaders(
    request,
    'GET, POST, OPTIONS',
    'Content-Type, Authorization, X-Looney-Browser-Id, X-Looney-Job-Token',
  );
}

function jsonResponse(request, body, status = 200, headers = {}) {
  return securityJsonResponse(request, body, status, {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Looney-Browser-Id, X-Looney-Job-Token',
    ...headers,
  });
}

function hashIdentifier(value) {
  return createHash('sha256')
    .update(`${process.env.LOONEY_RATE_LIMIT_SALT || 'looney-rate-limit'}:${value}`)
    .digest('hex');
}

function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_SECRET;
  if (!url || !key) throw new Error('Supabase rate-limit storage is not configured');
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function getAuthenticatedUserId(request) {
  const authorization = getHeader(request, 'authorization') || '';
  if (!authorization.toLowerCase().startsWith('bearer ')) return null;
  try {
    const { data } = await getSupabaseAdmin().auth.getUser(authorization.slice(7).trim());
    return data.user?.id || null;
  } catch {
    return null;
  }
}

async function consumeRateLimit(request) {
  const browserId = getHeader(request, 'x-looney-browser-id');
  if (browserId && String(browserId).length > 200) {
    return { allowed: false, error: 'The browser identifier is invalid.' };
  }
  const userId = await getAuthenticatedUserId(request);
  const clientIp = getClientIp(request);
  const buckets = [];
  if (browserId) buckets.push({ type: 'browser', hash: hashIdentifier(`browser:${browserId}`) });
  if (userId) {
    buckets.push({ type: 'ip', hash: hashIdentifier(`ip:${clientIp || 'unknown'}`) });
    buckets.push({ type: 'account', hash: hashIdentifier(`account:${userId}`), user_id: userId });
  } else {
    if (!clientIp) return { allowed: false, error: 'Unable to verify the anonymous request identity.' };
    buckets.push({ type: 'ip', hash: hashIdentifier(`ip:${clientIp}`) });
  }

  const { data, error } = await getSupabaseAdmin().rpc('consume_looney_check_rate_limit', {
    p_buckets: buckets,
    p_limit: DAILY_CHECK_LIMIT,
    p_consume: true,
  });
  if (error) throw new Error('Unable to verify check limit');
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.allowed) {
    return {
      allowed: false,
      retryAfter: Number(result?.retry_after_seconds || 86400),
      buckets,
    };
  }
  return { allowed: true, buckets };
}

function getLooneyBaseUrl() {
  const configuredUrl = new URL(process.env.LOONEY_API_URL || DEFAULT_LOONEY_URL);
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(configuredUrl.hostname);
  if ((configuredUrl.protocol !== 'https:' && !(isLocal && configuredUrl.protocol === 'http:')) ||
    configuredUrl.username || configuredUrl.password) {
    throw new Error('Looney upstream configuration is invalid');
  }
  configuredUrl.pathname = configuredUrl.pathname.replace(/\/(?:check|jobs)\/?$/, '') || '/';
  configuredUrl.search = '';
  configuredUrl.hash = '';
  return configuredUrl.toString().replace(/\/$/, '');
}

function getJobId(request) {
  const requestUrl = new URL(request.url || '/api/looney-check', 'http://localhost');
  const jobId = requestUrl.searchParams.get('job_id');
  if (!jobId || !/^[A-Za-z0-9_-]{1,200}$/.test(jobId)) return null;
  return jobId;
}

function upstreamHeaders(contentType, accept = 'application/json') {
  const headers = { Accept: accept };
  if (contentType) headers['Content-Type'] = contentType;
  if (process.env.LOONEY_API_KEY) headers['X-API-Key'] = process.env.LOONEY_API_KEY;
  return headers;
}

export async function proxyUpstreamResponse(request, response, capabilitySecret = null) {
  if (!response.ok) {
    return jsonResponse(request, {
      error: response.status === 404 ? 'Job not found' : 'The copyright service returned an error',
    }, response.status);
  }

  let responseBody;
  try {
    responseBody = await response.json();
  } catch {
    return jsonResponse(request, { error: 'The copyright service returned an invalid response' }, 502);
  }

  if (capabilitySecret && responseBody && typeof responseBody === 'object' && responseBody.job_id) {
    const jobId = String(responseBody.job_id);
    responseBody = {
      ...responseBody,
      job_token: mintJobCapability(jobId, { secret: capabilitySecret }),
      status_url: `/api/looney-check?job_id=${encodeURIComponent(jobId)}`,
    };
  }

  return jsonResponse(request, responseBody, response.status);
}

async function proxyJobEvents(request, jobId) {
  const response = await fetch(`${getLooneyBaseUrl()}/jobs/${encodeURIComponent(jobId)}/events`, {
    headers: upstreamHeaders(undefined, 'text/event-stream'),
    signal: AbortSignal.timeout(300000),
  });
  if (!response.ok || !response.body) return await proxyUpstreamResponse(request, response);

  return new Response(response.body, {
    status: response.status,
    headers: {
      ...corsHeaders(request),
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

async function readBody(request) {
  if (Buffer.isBuffer(request.body) || request.body instanceof Uint8Array) {
    return Buffer.from(request.body);
  }
  if (request.body && typeof request.body !== 'object') {
    return Buffer.from(String(request.body));
  }
  if (!request[Symbol.asyncIterator]) return Buffer.alloc(0);

  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_UPLOAD_BYTES + 1024 * 1024) {
      throw new ValidationError('Upload exceeds the 50 MB limit');
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export async function buildUpstreamRequest(request) {
  const contentType = getHeader(request, 'content-type') || '';
  if (contentType.toLowerCase().startsWith('multipart/form-data')) {
    const body = await readBody(request);
    if (body.length > MAX_UPLOAD_BYTES + 1024 * 1024) {
      throw new ValidationError('Upload exceeds the 50 MB limit');
    }
    return { body, contentType };
  }

  let payload;
  try {
    payload = await readJsonBody(request, 16384);
  } catch (error) {
    if (error instanceof HttpError) throw new ValidationError(error.message);
    throw error;
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
    (typeof payload.spotify_url !== 'string' && typeof payload.file_url !== 'string')) {
    throw new ValidationError('Provide a Spotify track URL or an audio file');
  }

  if (typeof payload.file_url === 'string') {
    const fileUrl = normalizeLooneyFileUrl(payload.file_url);
    if (!fileUrl) {
      throw new ValidationError('Enter a valid UploadThing or RenderDragon catalog file URL');
    }
    return { body: JSON.stringify({ file_url: fileUrl }), contentType: 'application/json' };
  }

  let spotifyUrl;
  try {
    spotifyUrl = new URL(payload.spotify_url);
  } catch {
    throw new ValidationError('Enter a valid Spotify track URL');
  }
  if (spotifyUrl.protocol !== 'https:' || spotifyUrl.hostname !== 'open.spotify.com' ||
    !spotifyUrl.pathname.startsWith('/track/') || spotifyUrl.username || spotifyUrl.password || spotifyUrl.port) {
    throw new ValidationError('Enter a valid Spotify track URL');
  }

  return {
    body: JSON.stringify({ spotify_url: spotifyUrl.toString() }),
    contentType: 'application/json',
  };
}

export async function authorizeJobRead(request, jobId, stream, deps = {}) {
  const token = getHeader(request, JOB_TOKEN_HEADER);
  if (!token || token.length > 4096) {
    return { response: jsonResponse(request, { error: 'A job capability is required' }, 401) };
  }

  let secret;
  try {
    secret = getJobCapabilitySecret(deps.env);
  } catch {
    return { response: jsonResponse(request, { error: 'Server configuration error' }, 503) };
  }
  const verified = verifyJobCapability(token, jobId, { secret });
  if (!verified.ok) {
    return { response: jsonResponse(request, { error: 'Invalid or expired job capability' }, 403) };
  }

  const ip = getClientIp(request);
  if (!ip) {
    return { response: jsonResponse(request, { error: 'Unable to verify the request identity' }, 503) };
  }
  const namespace = stream ? 'looney-sse' : 'looney-status';
  const fast = checkMemoryRateLimit(`${namespace}:ip:${ip}`, stream ? 20 : 120, 60000, deps.now ?? Date.now());
  if (!fast.allowed) {
    return {
      response: jsonResponse(request, { error: 'Too many status requests', retry_after_seconds: fast.retryAfter }, 429, {
        'Retry-After': String(fast.retryAfter),
      }),
    };
  }

  try {
    const quota = await consumeDailyLimit(request, {
      namespace,
      limit: stream ? 50 : 600,
      capability: token,
      includeIp: false,
    }, deps);
    if (!quota.allowed) {
      return {
        response: jsonResponse(request, { error: 'Job status limit reached', retry_after_seconds: quota.retryAfter }, 429, {
          'Retry-After': String(quota.retryAfter),
        }),
      };
    }
  } catch {
    return { response: jsonResponse(request, { error: 'Unable to verify the request quota' }, 503) };
  }

  return {};
}

export async function handler(request, deps = {}) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (request.method === 'GET') {
    const jobId = getJobId(request);
    if (!jobId) return jsonResponse(request, { error: 'Missing or invalid job ID' }, 400);
    const stream = new URL(request.url || '/api/looney-check', 'http://localhost').searchParams.get('stream') === '1';
    const access = await authorizeJobRead(request, jobId, stream, deps);
    if (access.response) return access.response;

    try {
      if (stream) return await proxyJobEvents(request, jobId);
      const response = await fetch(`${getLooneyBaseUrl()}/jobs/${encodeURIComponent(jobId)}`, {
        headers: upstreamHeaders(),
        signal: AbortSignal.timeout(10000),
      });
      return await proxyUpstreamResponse(request, response);
    } catch (error) {
      console.error('Looney job read error:', error instanceof Error ? error.message : error);
      return jsonResponse(request, { error: 'Unable to read the copyright job' }, 502);
    }
  }

  if (request.method !== 'POST') {
    return jsonResponse(request, { error: 'Method not allowed' }, 405);
  }

  let capabilitySecret;
  try {
    capabilitySecret = getJobCapabilitySecret(deps.env);
  } catch {
    return jsonResponse(request, { error: 'Server configuration error' }, 503);
  }

  try {
    const invocationDeadline = Date.now() + INVOCATION_BUDGET_MS;
    const upstream = await buildUpstreamRequest(request);
    const rateLimit = await consumeRateLimit(request);
    if (!rateLimit.allowed) {
      const retryAfter = String(rateLimit.retryAfter || 86400);
      const status = rateLimit.error ? 503 : 429;
      return jsonResponse(request, {
        error: rateLimit.error || `Daily limit reached. You can run up to ${DAILY_CHECK_LIMIT} checks per day.`,
        retry_after_seconds: Number(retryAfter),
      }, status);
    }

    // Quota is intentionally consumed once the validated request reaches the
    // upstream. Network/upstream failures are not refunded, preventing free
    // repeated retries and quota-reset abuse.
    const remainingBudgetMs = Math.max(0, invocationDeadline - Date.now());
    const response = await fetch(`${getLooneyBaseUrl()}/jobs`, {
      method: 'POST',
      headers: upstreamHeaders(upstream.contentType),
      body: upstream.body,
      signal: AbortSignal.timeout(remainingBudgetMs),
    });
    return await proxyUpstreamResponse(request, response, capabilitySecret);
  } catch (error) {
    if (error instanceof ValidationError) {
      return jsonResponse(request, { error: error.message }, 400);
    }
    console.error('Looney check error:', error instanceof Error ? error.message : error);
    return jsonResponse(request, { error: 'Unable to check this track' }, 502);
  }
}

export default { fetch: handler };
