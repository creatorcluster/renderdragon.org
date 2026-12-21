import { createClient } from '@supabase/supabase-js';

export function resolveEnv(env = process.env) {
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL || '';
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
  return {
    supabaseUrl,
    anonKey,
    // Supabase's OAuth authorization endpoints require the legacy anon JWT.
    oauthApikey: env.SUPABASE_OAUTH_APIKEY || env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || anonKey,
    serviceRoleKey: env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_SECRET || '',
  };
}

export function createServerClients(env, createClientImpl = createClient) {
  const config = resolveEnv(env);
  if (!config.supabaseUrl || !config.anonKey) throw new Error('Supabase configuration missing');
  if (!config.serviceRoleKey) throw new Error('Supabase service role key not configured');

  const userClientFor = (token) => createClientImpl(config.supabaseUrl, config.anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const serviceClient = createClientImpl(config.supabaseUrl, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { config, userClientFor, serviceClient };
}

export async function getUserFromToken(userClientFor, token) {
  try {
    const { data, error } = await userClientFor(token).auth.getUser();
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}

export async function fetchAuthorizationDetails(fetchImpl, config, userToken, authorizationId) {
  const response = await fetchImpl(
    `${config.supabaseUrl}/auth/v1/oauth/authorizations/${encodeURIComponent(authorizationId)}`,
    { headers: { apikey: config.oauthApikey, Authorization: `Bearer ${userToken}` } },
  );
  if (!response.ok) return { ok: false, status: response.status };
  return { ok: true, data: await response.json() };
}

export async function postConsentDecision(fetchImpl, config, userToken, authorizationId, action) {
  const response = await fetchImpl(
    `${config.supabaseUrl}/auth/v1/oauth/authorizations/${encodeURIComponent(authorizationId)}/consent`,
    {
      method: 'POST',
      headers: {
        apikey: config.oauthApikey,
        Authorization: `Bearer ${userToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ action }),
    },
  );
  if (!response.ok) return { ok: false, status: response.status };
  return { ok: true, data: await response.json() };
}

/** Compensate when approval succeeded but validation/recording subsequently failed. */
export async function revokeOAuthGrant(fetchImpl, config, userToken, clientId) {
  if (!clientId) return { ok: false, status: 400 };
  const response = await fetchImpl(
    `${config.supabaseUrl}/auth/v1/user/oauth/grants?client_id=${encodeURIComponent(clientId)}`,
    {
      method: 'DELETE',
      headers: { apikey: config.oauthApikey, Authorization: `Bearer ${userToken}` },
    },
  );
  return { ok: response.ok, status: response.status };
}

const PARTNER_APP_SELECT =
  'id, org_id, supabase_client_id, name, description, logo_url, redirect_uris, permissions, status, partner_orgs!inner(status)';

function orgStatusOf(app) {
  const org = Array.isArray(app.partner_orgs) ? app.partner_orgs[0] : app.partner_orgs;
  return org?.status ?? null;
}

export async function loadActivePartnerApp(serviceClient, clientId) {
  const { data, error } = await serviceClient
    .from('partner_apps')
    .select(PARTNER_APP_SELECT)
    .eq('supabase_client_id', clientId)
    .maybeSingle();
  if (error || !data) return null;
  if (data.status !== 'active' || orgStatusOf(data) !== 'active') return null;
  return data;
}

export async function listActivePartnerApps(serviceClient) {
  const { data, error } = await serviceClient
    .from('partner_apps')
    .select(PARTNER_APP_SELECT)
    .eq('status', 'active')
    .limit(1000);
  if (error || !Array.isArray(data)) return [];
  return data.filter((app) => orgStatusOf(app) === 'active');
}

export async function findActiveConsent(serviceClient, appId, userId) {
  const { data, error } = await serviceClient
    .from('partner_consents')
    .select('id, revoked_at')
    .eq('app_id', appId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data || data.revoked_at) return null;
  return data;
}

export async function loadProfileSnapshot(serviceClient, user, grantedPermissions) {
  const { data: profile } = await serviceClient
    .from('profiles')
    .select('display_name, username, avatar_url')
    .eq('id', user.id)
    .maybeSingle();
  const metadata = user.user_metadata ?? {};
  return {
    display_name: profile?.display_name ?? metadata.full_name ?? null,
    username: profile?.username ?? null,
    avatar_url: profile?.avatar_url ?? metadata.avatar_url ?? null,
    email: grantedPermissions.includes('email') ? user.email ?? null : null,
  };
}

export async function recordConsentGrant(serviceClient, { appId, userId, permissions, snapshot }) {
  const now = new Date().toISOString();
  const { error } = await serviceClient.from('partner_consents').upsert(
    {
      app_id: appId,
      user_id: userId,
      granted_permissions: permissions,
      display_name: snapshot.display_name ?? null,
      username: snapshot.username ?? null,
      avatar_url: snapshot.avatar_url ?? null,
      email: snapshot.email ?? null,
      granted_at: now,
      revoked_at: null,
      last_seen_at: now,
    },
    { onConflict: 'app_id,user_id' },
  );
  if (error) throw new Error(error.message);
}

/** Revoke a consent after proving ownership or membership; works with old and new RLS. */
export async function revokeConsentForCaller(serviceClient, { consentId, userId }) {
  const { data: consent, error } = await serviceClient
    .from('partner_consents')
    .select('id, user_id, app_id, revoked_at')
    .eq('id', consentId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!consent) return null;

  const own = consent.user_id === userId;
  const { data: app, error: appError } = await serviceClient
    .from('partner_apps')
    .select('org_id, supabase_client_id')
    .eq('id', consent.app_id)
    .maybeSingle();
  if (appError) throw new Error(appError.message);

  if (!own) {
    if (!app) return null;
    const { data: membership, error: membershipError } = await serviceClient
      .from('partner_members')
      .select('user_id')
      .eq('org_id', app.org_id)
      .eq('user_id', userId)
      .maybeSingle();
    if (membershipError) throw new Error(membershipError.message);
    if (!membership) return null;
  }

  const { error: updateError } = await serviceClient
    .from('partner_consents')
    .update({ revoked_at: consent.revoked_at ?? new Date().toISOString() })
    .eq('id', consentId);
  if (updateError) throw new Error(updateError.message);

  return { clientId: own ? app?.supabase_client_id ?? null : null };
}
