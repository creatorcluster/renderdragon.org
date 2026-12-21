import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from './oauth-consent.js';
import { clearMemoryRateLimits } from './_security/rateLimit.js';

const ENV = {
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
};
const USER = {
  id: 'user-1',
  email: 'user@example.com',
  user_metadata: { full_name: 'Test User', avatar_url: 'https://img.example.com/a.png' },
};
const APP = {
  id: 'app-1',
  org_id: 'org-1',
  supabase_client_id: 'client-1',
  name: 'Partner App',
  description: 'Does things',
  logo_url: null,
  redirect_uris: ['https://partner.example.com/callback'],
  permissions: ['profile', 'email'],
  status: 'active',
  partner_orgs: { status: 'active' },
};
const PENDING = {
  authorization_id: 'auth-1',
  redirect_uri: 'https://partner.example.com/callback',
  client: { id: 'client-1', name: 'Partner App', uri: 'https://partner.example.com', logo_uri: '' },
  user: { id: 'user-1', email: 'user@example.com' },
  scope: 'openid profile email',
};
const AUTO_APPROVED = {
  user_id: 'user-1',
  redirect_url: 'https://partner.example.com/callback?code=abc&state=xyz',
};
const CONSENT_ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => clearMemoryRateLimits());

function makeCreateClient(state, calls) {
  return (url, key) => {
    if (key === ENV.SUPABASE_SERVICE_ROLE_KEY) {
      const matches = (row, filters) => Object.entries(filters)
        .every(([column, value]) => row[column] === value);
      const resolveOne = (table, filters) => {
        if (table === 'partner_apps') return state.apps.find((app) => matches(app, filters)) ?? null;
        if (table === 'partner_consents') {
          return state.consents.find((consent) => matches(consent, filters)) ?? null;
        }
        if (table === 'partner_members') {
          return (state.members ?? []).find((member) => matches(member, filters)) ?? null;
        }
        if (table === 'profiles') return state.profile ?? null;
        return null;
      };
      const resolveMany = (table, filters) => {
        if (table === 'partner_apps' && filters.status === 'active') {
          return state.apps.filter((app) => app.status === 'active');
        }
        return [];
      };
      return {
        from: (table) => {
          const filters = {};
          let operation = 'select';
          const builder = {
            select: () => { operation = 'select'; return builder; },
            eq: (column, value) => { filters[column] = value; return builder; },
            limit: () => builder,
            maybeSingle: () => Promise.resolve({ data: resolveOne(table, filters), error: null }),
            update: (row) => {
              operation = 'update';
              calls.updates.push({ table, row, filters });
              return builder;
            },
            upsert: (row, options) => {
              calls.upserts.push({ table, row, options });
              return Promise.resolve({ error: state.upsertError ?? null });
            },
            then: (resolve) => resolve(operation === 'update'
              ? { data: null, error: state.updateError ?? null }
              : { data: resolveMany(table, filters), error: null }),
          };
          return builder;
        },
      };
    }
    return {
      auth: {
        getUser: async () => state.user
          ? { data: { user: state.user }, error: null }
          : { data: { user: null }, error: { message: 'invalid token' } },
      },
    };
  };
}

function makeFetch(state, calls) {
  return async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body });
    if (url.includes('/user/oauth/grants')) {
      const status = state.grantRevokeStatus ?? 200;
      return { ok: status >= 200 && status < 300, status, json: async () => ({}) };
    }
    if (url.endsWith('/consent')) {
      const status = state.consentStatus ?? 200;
      return { ok: status >= 200 && status < 300, status, json: async () => state.consentResponse ?? {} };
    }
    if (url.includes('/oauth/authorizations/')) {
      const status = state.detailsStatus ?? 200;
      return { ok: status >= 200 && status < 300, status, json: async () => state.details ?? {} };
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
}

function makeReq(body, { token = 'user-token', origin = 'https://renderdragon.org', method = 'POST' } = {}) {
  return {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(origin ? { origin } : {}),
      'x-vercel-ip': '203.0.113.50',
    },
    body,
  };
}

function setup(overrides = {}) {
  const state = {
    user: USER,
    apps: [APP],
    consents: [],
    members: [],
    profile: { display_name: 'Test User', username: 'tester', avatar_url: null },
    details: PENDING,
    consentResponse: { redirect_url: 'https://partner.example.com/callback?code=fresh&state=xyz' },
    ...overrides,
  };
  const calls = { upserts: [], updates: [], fetches: [] };
  const handler = createHandler({
    env: ENV,
    createClientImpl: makeCreateClient(state, calls),
    fetchImpl: makeFetch(state, calls.fetches),
  });
  return { state, calls, handler };
}

test('authentication, origin, method and body validation fail closed', async () => {
  const { handler } = setup();
  assert.equal((await handler(makeReq({ action: 'load', authorization_id: 'auth-1' }, { token: null }))).status, 401);
  assert.equal((await handler(makeReq({ action: 'load', authorization_id: 'auth-1' }, { origin: 'https://evil.example' }))).status, 403);
  assert.equal((await handler(makeReq({ action: 'load', authorization_id: 'auth-1' }, { method: 'GET' }))).status, 405);
  assert.equal((await handler(makeReq({ action: 'load' }))).status, 400);
  assert.equal((await handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: 'yes' }))).status, 400);

  const invalid = setup({ user: null });
  assert.equal((await invalid.handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 401);
});

test('load refuses unknown, suspended and cross-user requests', async () => {
  assert.equal((await setup({ apps: [] }).handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);
  assert.equal((await setup({ apps: [{ ...APP, status: 'suspended' }] }).handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);
  assert.equal((await setup({ apps: [{ ...APP, partner_orgs: { status: 'suspended' } }] }).handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);
  assert.equal((await setup({ details: { ...PENDING, user: { id: 'user-2' } } }).handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);
  assert.equal((await setup({ details: { ...PENDING, user: null } }).handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);
  assert.equal((await setup({ details: { ...PENDING, authorization_id: 'other-id' } }).handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);
});

test('auto-approve fails closed when owner data is missing or belongs to another user', async () => {
  const consents = [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }];
  for (const details of [
    { redirect_url: AUTO_APPROVED.redirect_url },
    { ...AUTO_APPROVED, user_id: 'user-2' },
  ]) {
    const { handler } = setup({ details, consents });
    const response = await handler(makeReq({ action: 'load', authorization_id: 'auth-1' }));
    assert.equal(response.status, 403);
    assert.equal('redirect_url' in (await response.json()), false);
  }
});

test('load validates redirect and scopes before showing consent', async () => {
  const badRedirect = setup({ details: { ...PENDING, redirect_uri: 'https://evil.example/callback' } });
  assert.equal((await badRedirect.handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);
  const badScope = setup({ details: { ...PENDING, scope: 'openid profile email phone' } });
  assert.equal((await badScope.handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);

  const valid = setup({ apps: [{ ...APP, permissions: ['profile', 'email', 'bogus'] }] });
  const response = await valid.handler(makeReq({ action: 'load', authorization_id: 'auth-1' }));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'ready');
  assert.deepEqual(body.app.permissions, ['profile', 'email']);
  assert.equal(body.authorization.redirectUri, 'https://partner.example.com/callback');
});

test('auto-approve requires one active app and resets stale grants', async () => {
  const active = setup({
    details: AUTO_APPROVED,
    consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }],
  });
  const response = await active.handler(makeReq({ action: 'load', authorization_id: 'auth-1' }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).redirect_url, AUTO_APPROVED.redirect_url);

  for (const consents of [
    [],
    [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: '2026-01-01T00:00:00Z' }],
  ]) {
    const denied = setup({ details: AUTO_APPROVED, consents });
    const deniedResponse = await denied.handler(makeReq({ action: 'load', authorization_id: 'auth-1' }));
    assert.equal(deniedResponse.status, 409);
    const body = await deniedResponse.json();
    assert.equal(body.code, 'reauthorization_required');
    assert.equal('redirect_url' in body, false);
    const grant = denied.calls.fetches.find((call) => call.url.includes('/user/oauth/grants'));
    assert.equal(grant.method, 'DELETE');
    assert.equal(grant.url.includes('client_id=client-1'), true);
  }

  const ambiguous = setup({
    details: AUTO_APPROVED,
    apps: [APP, { ...APP, id: 'app-2', supabase_client_id: 'client-2' }],
    consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }],
  });
  assert.equal((await ambiguous.handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 403);
});

test('stale auto-approval reset allows a fresh pending consent on the next attempt', async () => {
  const { handler, state } = setup({
    details: AUTO_APPROVED,
    consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: '2026-01-01T00:00:00Z' }],
  });
  assert.equal((await handler(makeReq({ action: 'load', authorization_id: 'auth-1' }))).status, 409);
  state.details = { ...PENDING, authorization_id: 'auth-2' };
  const next = await handler(makeReq({ action: 'load', authorization_id: 'auth-2' }));
  assert.equal(next.status, 200);
  assert.equal((await next.json()).status, 'ready');
});

test('stale auto-approval reset fails closed when grant revocation fails', async () => {
  const { handler } = setup({ details: AUTO_APPROVED, consents: [], grantRevokeStatus: 500 });
  const response = await handler(makeReq({ action: 'load', authorization_id: 'auth-1' }));
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.equal(body.oauth_revoked, false);
  assert.equal('redirect_url' in body, false);
});

test('stale auto-approval reset accepts an already absent grant', async () => {
  for (const grantRevokeStatus of [404, 410]) {
    const { handler } = setup({ details: AUTO_APPROVED, consents: [], grantRevokeStatus });
    const response = await handler(makeReq({ action: 'load', authorization_id: 'auth-1' }));
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'reauthorization_required');
  }
});

test('decide validates before Supabase and records only after successful approval', async () => {
  const suspended = setup({ apps: [{ ...APP, status: 'suspended' }] });
  const suspendedResponse = await suspended.handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: true }));
  assert.equal(suspendedResponse.status, 403);
  assert.equal(suspended.calls.fetches.some((call) => call.url.endsWith('/consent')), false);
  assert.equal(suspended.calls.upserts.length, 0);

  const { handler, calls } = setup();
  const response = await handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: true }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).redirect_url, 'https://partner.example.com/callback?code=fresh&state=xyz');
  const consentCall = calls.fetches.find((call) => call.url.endsWith('/consent'));
  assert.equal(JSON.parse(consentCall.body).action, 'approve');
  assert.equal(calls.upserts.length, 1);
  const row = calls.upserts[0].row;
  assert.equal(row.app_id, 'app-1');
  assert.equal(row.user_id, 'user-1');
  assert.deepEqual(row.granted_permissions, ['profile', 'email']);
  assert.equal(row.email, 'user@example.com');
  assert.equal(row.display_name, 'Test User');
  assert.equal(row.revoked_at, null);
  assert.equal(calls.upserts[0].options.onConflict, 'app_id,user_id');
});

test('approval records no email without the email permission', async () => {
  const { handler, calls } = setup({
    apps: [{ ...APP, permissions: ['profile'] }],
    details: { ...PENDING, scope: 'openid profile' },
  });
  const response = await handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: true }));
  assert.equal(response.status, 200);
  assert.equal(calls.upserts[0].row.email, null);
  assert.deepEqual(calls.upserts[0].row.granted_permissions, ['profile']);
});

test('post-approval failures compensate by revoking the Supabase grant', async () => {
  for (const overrides of [
    { consentResponse: {} },
    { consentResponse: { redirect_url: 'https://evil.example/cb?code=x' } },
    { upsertError: { message: 'db down' } },
  ]) {
    const { handler, calls } = setup(overrides);
    const response = await handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: true }));
    assert.ok(response.status === 500 || response.status === 502);
    assert.equal(calls.upserts.length, overrides.upsertError ? 1 : 0);
    const compensation = calls.fetches.find((call) => call.url.includes('/user/oauth/grants'));
    assert.ok(compensation, 'expected grant compensation');
    assert.equal(compensation.method, 'DELETE');
    assert.equal(compensation.url.includes('client_id=client-1'), true);
  }
});

test('decision errors and denial never record consent', async () => {
  const failed = setup({ consentStatus: 500 });
  const failedResponse = await failed.handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: true }));
  assert.equal(failedResponse.status, 502);
  assert.equal(failed.calls.upserts.length, 0);

  const denied = setup({
    consentResponse: { redirect_url: 'https://partner.example.com/callback?error=access_denied&state=xyz' },
  });
  const deniedResponse = await denied.handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: false }));
  assert.equal(deniedResponse.status, 200);
  assert.equal((await deniedResponse.json()).redirect_url.includes('error=access_denied'), true);
  assert.equal(JSON.parse(denied.calls.fetches.find((call) => call.url.endsWith('/consent')).body).action, 'deny');
  assert.equal(denied.calls.upserts.length, 0);
});

test('auto-approved decisions never re-approve or re-record', async () => {
  const { handler, calls } = setup({
    details: AUTO_APPROVED,
    consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }],
  });
  const response = await handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: true }));
  assert.equal(response.status, 200);
  assert.equal(calls.upserts.length, 0);
  assert.equal(calls.fetches.some((call) => call.url.endsWith('/consent')), false);
  const deny = await handler(makeReq({ action: 'decide', authorization_id: 'auth-1', approve: false }));
  assert.equal(deny.status, 409);
});

test('revoke validates consent_id', async () => {
  for (const body of [
    { action: 'revoke' },
    { action: 'revoke', consent_id: 'not-a-uuid' },
  ]) {
    const { handler, calls } = setup();
    const response = await handler(makeReq(body));
    assert.equal(response.status, 400);
    assert.equal(calls.updates.length, 0);
  }
});

test('owners can revoke and retry without changing the original timestamp', async () => {
  const consent = { id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null };
  const { handler, calls } = setup({ consents: [consent] });
  const response = await handler(makeReq({ action: 'revoke', consent_id: CONSENT_ID }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'revoked', oauth_revoked: true });
  assert.equal(calls.updates.length, 1);
  assert.equal(calls.updates[0].table, 'partner_consents');
  assert.equal(typeof calls.updates[0].row.revoked_at, 'string');
  const grant = calls.fetches.find((call) => call.url.includes('/user/oauth/grants'));
  assert.equal(grant.method, 'DELETE');
  assert.equal(grant.url.includes('client_id=client-1'), true);

  const revokedAt = '2026-01-01T00:00:00.000Z';
  const retry = setup({ consents: [{ ...consent, revoked_at: revokedAt }] });
  assert.equal((await retry.handler(makeReq({ action: 'revoke', consent_id: CONSENT_ID }))).status, 200);
  assert.equal(retry.calls.updates[0].row.revoked_at, revokedAt);
});

test('partner members can revoke without revoking their own OAuth grant', async () => {
  const { handler, calls } = setup({
    user: { ...USER, id: 'partner-1' },
    consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }],
    members: [{ org_id: 'org-1', user_id: 'partner-1' }],
  });
  const response = await handler(makeReq({ action: 'revoke', consent_id: CONSENT_ID }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'revoked', oauth_revoked: false });
  assert.equal(calls.updates.length, 1);
  assert.equal(calls.fetches.some((call) => call.url.includes('/user/oauth/grants')), false);
});

test('revoke denies missing consents and callers without ownership or membership', async () => {
  for (const overrides of [
    { consents: [] },
    { consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-2', revoked_at: null }] },
  ]) {
    const { handler, calls } = setup(overrides);
    const response = await handler(makeReq({ action: 'revoke', consent_id: CONSENT_ID }));
    assert.equal(response.status, 404);
    assert.equal(calls.updates.length, 0);
    assert.equal(calls.fetches.some((call) => call.url.includes('/user/oauth/grants')), false);
  }
});

test('own revocation succeeds without an OAuth client id', async () => {
  const { handler, calls } = setup({
    apps: [{ ...APP, supabase_client_id: null }],
    consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }],
  });
  const response = await handler(makeReq({ action: 'revoke', consent_id: CONSENT_ID }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'revoked', oauth_revoked: false });
  assert.equal(calls.updates.length, 1);
  assert.equal(calls.fetches.some((call) => call.url.includes('/user/oauth/grants')), false);
});

test('revoke reports partial failure when OAuth grant revocation fails', async () => {
  const { handler, calls } = setup({
    consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }],
    grantRevokeStatus: 500,
  });
  const response = await handler(makeReq({ action: 'revoke', consent_id: CONSENT_ID }));
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.equal(body.oauth_revoked, false);
  assert.match(body.error, /access was revoked/);
  assert.equal(calls.updates.length, 1);
});

test('revoke treats an already absent OAuth grant as success', async () => {
  for (const grantRevokeStatus of [404, 410]) {
    const { handler, calls } = setup({
      consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }],
      grantRevokeStatus,
    });
    const response = await handler(makeReq({ action: 'revoke', consent_id: CONSENT_ID }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'revoked', oauth_revoked: true });
    assert.equal(calls.updates.length, 1);
  }
});

test('revoke never calls OAuth grant revocation when the database update fails', async () => {
  const { handler, calls } = setup({
    consents: [{ id: CONSENT_ID, app_id: 'app-1', user_id: 'user-1', revoked_at: null }],
    updateError: { message: 'db down' },
  });
  const response = await handler(makeReq({ action: 'revoke', consent_id: CONSENT_ID }));
  assert.equal(response.status, 500);
  assert.equal(calls.fetches.some((call) => call.url.includes('/user/oauth/grants')), false);
});
