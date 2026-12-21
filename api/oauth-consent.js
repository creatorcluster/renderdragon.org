import { createClient } from '@supabase/supabase-js';
import { isAllowedOrigin } from './cors.js';
import { getClientIp, readJsonBody as readBoundedJsonBody } from './_security/http.js';
import { checkMemoryRateLimit } from './_security/rateLimit.js';
import {
  normalizeAuthorization,
  pickRedirectUrl,
  isRedirectAllowed,
  scopesAllowedByPermissions,
  sanitizeGrantedPermissions,
  getHeader,
} from './_oauthValidation.js';
import {
  createServerClients,
  getUserFromToken,
  fetchAuthorizationDetails,
  postConsentDecision,
  revokeOAuthGrant,
  loadActivePartnerApp,
  listActivePartnerApps,
  findActiveConsent,
  loadProfileSnapshot,
  recordConsentGrant,
  revokeConsentForCaller,
} from './_oauthServer.js';

const json = (status, payload, headers = {}) => new Response(JSON.stringify(payload), {
  status,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
});

const NOT_REGISTERED = "This app isn't a registered RenderDragon partner, so access can't be granted.";
const REDIRECT_NOT_REGISTERED = 'The redirect target is not registered for this app.';
const REAUTHORIZATION_REQUIRED = 'Previous access was revoked. Return to the app and restart sign-in to approve access again.';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validatePendingRequest(details, app) {
  if (!details.redirectUri || !isRedirectAllowed(details.redirectUri, app.redirect_uris)) {
    return REDIRECT_NOT_REGISTERED;
  }
  const scopeCheck = scopesAllowedByPermissions(details.scopes, app.permissions);
  return scopeCheck.ok ? null : scopeCheck.reason;
}

async function resolvePendingApp(serviceClient, details) {
  return details.clientId ? loadActivePartnerApp(serviceClient, details.clientId) : null;
}

async function resolveAutoApprovedApp(serviceClient, details) {
  if (details.clientId) {
    const app = await loadActivePartnerApp(serviceClient, details.clientId);
    if (!app) return null;
    return isRedirectAllowed(details.redirectUrl, app.redirect_uris) ? app : null;
  }
  const candidates = (await listActivePartnerApps(serviceClient)).filter((app) =>
    isRedirectAllowed(details.redirectUrl, app.redirect_uris),
  );
  return candidates.length === 1 ? candidates[0] : null;
}

export function createHandler(deps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const createClientImpl = deps.createClientImpl ?? createClient;
  const env = deps.env ?? process.env;

  async function compensateFailedApproval(ctx, app, clientId) {
    try {
      const result = await revokeOAuthGrant(
        fetchImpl,
        ctx.config,
        ctx.token,
        app?.supabase_client_id || clientId,
      );
      if (!result.ok) console.error(`oauth-consent: grant compensation returned ${result.status}`);
    } catch (error) {
      console.error('oauth-consent: grant compensation failed:', error instanceof Error ? error.message : error);
    }
  }

  async function rejectStaleAutoApproval(ctx, app) {
    const clientId = app.supabase_client_id;
    if (!clientId) {
      return json(502, {
        error: 'Previous access could not be reset because this app has no OAuth client id. Contact the app owner.',
        oauth_revoked: false,
      }, ctx.corsHeaders);
    }

    let grant;
    try {
      grant = await revokeOAuthGrant(fetchImpl, ctx.config, ctx.token, clientId);
    } catch {
      grant = { ok: false, status: 0 };
    }
    const grantAlreadyAbsent = grant.status === 404 || grant.status === 410;
    if (!grant.ok && !grantAlreadyAbsent) {
      return json(502, {
        error: 'Could not reset previous access. Try again.',
        oauth_revoked: false,
      }, ctx.corsHeaders);
    }
    return json(409, {
      error: REAUTHORIZATION_REQUIRED,
      code: 'reauthorization_required',
      oauth_revoked: true,
    }, ctx.corsHeaders);
  }

  async function loadDetailsOrRespond(ctx) {
    const result = await fetchAuthorizationDetails(fetchImpl, ctx.config, ctx.token, ctx.authorizationId);
    if (!result.ok) {
      return { response: json(404, { error: 'Could not load this authorization request.' }, ctx.corsHeaders) };
    }
    const details = normalizeAuthorization(ctx.authorizationId, result.data);
    if (details.responseAuthorizationId && details.responseAuthorizationId !== ctx.authorizationId) {
      return { response: json(403, { error: 'Authorization request mismatch.' }, ctx.corsHeaders) };
    }
    // Every response must prove ownership, including redirect-only auto-approvals.
    // Missing owner data fails closed; an active consent alone is not proof.
    if (details.userId !== ctx.user.id) {
      return { response: json(403, { error: 'This authorization request belongs to a different account.' }, ctx.corsHeaders) };
    }
    return { details };
  }

  async function handleLoad(ctx) {
    const { details, response } = await loadDetailsOrRespond(ctx);
    if (response) return response;

    if (details.redirectUrl) {
      const app = await resolveAutoApprovedApp(ctx.serviceClient, details);
      if (!app) return json(403, { error: NOT_REGISTERED }, ctx.corsHeaders);
      const active = await findActiveConsent(ctx.serviceClient, app.id, ctx.user.id);
      if (!active) return rejectStaleAutoApproval(ctx, app);
      return json(200, { status: 'redirect', redirect_url: details.redirectUrl }, ctx.corsHeaders);
    }

    const app = await resolvePendingApp(ctx.serviceClient, details);
    if (!app) return json(403, { error: NOT_REGISTERED }, ctx.corsHeaders);
    const invalid = validatePendingRequest(details, app);
    if (invalid) return json(403, { error: invalid }, ctx.corsHeaders);

    return json(200, {
      status: 'ready',
      authorization: {
        authorizationId: details.authorizationId,
        clientId: details.clientId,
        clientName: details.clientName,
        clientLogoUrl: details.clientLogoUrl,
        redirectUri: details.redirectUri,
        scopes: details.scopes,
      },
      app: {
        id: app.id,
        name: app.name,
        description: app.description ?? null,
        logo_url: app.logo_url ?? null,
        permissions: sanitizeGrantedPermissions(app.permissions),
      },
    }, ctx.corsHeaders);
  }

  async function handleDecide(ctx) {
    const { details, response } = await loadDetailsOrRespond(ctx);
    if (response) return response;

    if (details.redirectUrl) {
      const app = await resolveAutoApprovedApp(ctx.serviceClient, details);
      if (!app) return json(403, { error: NOT_REGISTERED }, ctx.corsHeaders);
      const active = await findActiveConsent(ctx.serviceClient, app.id, ctx.user.id);
      if (!active) return rejectStaleAutoApproval(ctx, app);
      if (!ctx.approve) {
        return json(409, {
          error: 'This authorization was already approved. Return to the app and restart sign-in, or revoke it from Connected apps.',
        }, ctx.corsHeaders);
      }
      return json(200, { status: 'redirect', redirect_url: details.redirectUrl }, ctx.corsHeaders);
    }

    const app = await resolvePendingApp(ctx.serviceClient, details);
    if (!app) return json(403, { error: NOT_REGISTERED }, ctx.corsHeaders);
    const invalid = validatePendingRequest(details, app);
    if (invalid) return json(403, { error: invalid }, ctx.corsHeaders);

    const decision = await postConsentDecision(
      fetchImpl,
      ctx.config,
      ctx.token,
      ctx.authorizationId,
      ctx.approve ? 'approve' : 'deny',
    );
    if (!decision.ok) {
      return json(502, { error: `The authorization service could not record your decision (${decision.status}).` }, ctx.corsHeaders);
    }

    const redirectUrl = pickRedirectUrl(decision.data);
    if (ctx.approve && !redirectUrl) {
      await compensateFailedApproval(ctx, app, details.clientId);
      return json(502, { error: 'The authorization service returned no redirect target.' }, ctx.corsHeaders);
    }
    if (redirectUrl && !isRedirectAllowed(redirectUrl, app.redirect_uris)) {
      if (ctx.approve) await compensateFailedApproval(ctx, app, details.clientId);
      return json(502, { error: 'The authorization service returned an unexpected redirect target.' }, ctx.corsHeaders);
    }

    if (ctx.approve) {
      try {
        const granted = sanitizeGrantedPermissions(app.permissions);
        const snapshot = await loadProfileSnapshot(ctx.serviceClient, ctx.user, granted);
        await recordConsentGrant(ctx.serviceClient, {
          appId: app.id,
          userId: ctx.user.id,
          permissions: granted,
          snapshot,
        });
      } catch (error) {
        await compensateFailedApproval(ctx, app, details.clientId);
        throw error;
      }
    }

    return json(200, { status: redirectUrl ? 'redirect' : 'done', redirect_url: redirectUrl ?? null }, ctx.corsHeaders);
  }

  async function handleRevoke(ctx) {
    const result = await revokeConsentForCaller(ctx.serviceClient, {
      consentId: ctx.consentId,
      userId: ctx.user.id,
    });
    if (!result) return json(404, { error: 'Consent not found.' }, ctx.corsHeaders);
    if (!result.clientId) {
      return json(200, { status: 'revoked', oauth_revoked: false }, ctx.corsHeaders);
    }

    let grant;
    try {
      grant = await revokeOAuthGrant(fetchImpl, ctx.config, ctx.token, result.clientId);
    } catch {
      grant = { ok: false, status: 0 };
    }
    const grantAlreadyAbsent = grant.status === 404 || grant.status === 410;
    if (!grant.ok && !grantAlreadyAbsent) {
      return json(502, {
        error: 'RenderDragon access was revoked, but Supabase grant revocation failed. Try again.',
        oauth_revoked: false,
      }, ctx.corsHeaders);
    }
    return json(200, { status: 'revoked', oauth_revoked: true }, ctx.corsHeaders);
  }

  return async function handler(req) {
    const origin = getHeader(req, 'origin');
    if (origin && !isAllowedOrigin(origin)) return json(403, { error: 'Origin not allowed' });
    const corsHeaders = origin ? {
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    } : {};

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    if (req.method !== 'POST') return json(405, { error: 'Method not allowed' }, corsHeaders);

    const authHeader = getHeader(req, 'authorization') ?? '';
    const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) return json(401, { error: 'Missing or invalid authorization header' }, corsHeaders);

    let clients;
    try {
      clients = createServerClients(env, createClientImpl);
    } catch (error) {
      console.error('oauth-consent configuration error:', error instanceof Error ? error.message : error);
      return json(500, { error: 'Server configuration error' }, corsHeaders);
    }

    const user = await getUserFromToken(clients.userClientFor, token);
    if (!user) return json(401, { error: 'Invalid or expired session' }, corsHeaders);

    const ip = getClientIp(req);
    if (!ip) return json(503, { error: 'Unable to verify the request identity' }, corsHeaders);
    const fast = checkMemoryRateLimit(`oauth-consent:${user.id}:${ip}`, 120, 60000, deps.now ?? Date.now());
    if (!fast.allowed) {
      return json(429, { error: 'Too many consent requests', retry_after_seconds: fast.retryAfter }, {
        ...corsHeaders,
        'Retry-After': String(fast.retryAfter),
      });
    }

    let body;
    try {
      body = await readBoundedJsonBody(req, 16384);
    } catch (error) {
      return json(typeof error?.status === 'number' ? error.status : 400, { error: 'Invalid JSON request' }, corsHeaders);
    }
    const action = typeof body.action === 'string' ? body.action : '';
    const authorizationId = typeof body.authorization_id === 'string' ? body.authorization_id.trim() : '';
    const consentId = typeof body.consent_id === 'string' ? body.consent_id.trim() : '';
    if (!['load', 'decide', 'revoke'].includes(action)) {
      return json(400, { error: 'Unknown action' }, corsHeaders);
    }
    if (action === 'revoke' && (!consentId || !UUID_PATTERN.test(consentId))) {
      return json(400, { error: 'Missing or invalid consent_id' }, corsHeaders);
    }
    if (action !== 'revoke' && (!authorizationId || authorizationId.length > 200)) {
      return json(400, { error: 'Missing or invalid authorization_id' }, corsHeaders);
    }

    const ctx = {
      config: clients.config,
      serviceClient: clients.serviceClient,
      token,
      user,
      authorizationId,
      consentId,
      approve: body.approve === true,
      corsHeaders,
    };

    try {
      if (action === 'load') return await handleLoad(ctx);
      if (action === 'revoke') return await handleRevoke(ctx);
      if (action === 'decide') {
        if (typeof body.approve !== 'boolean') return json(400, { error: 'approve must be a boolean' }, corsHeaders);
        return await handleDecide(ctx);
      }
      return json(400, { error: 'Unknown action' }, corsHeaders);
    } catch (error) {
      console.error('oauth-consent error:', error instanceof Error ? error.message : error);
      return json(500, { error: 'Could not complete the request' }, corsHeaders);
    }
  };
}

export const handler = createHandler();
export default { fetch: handler };
