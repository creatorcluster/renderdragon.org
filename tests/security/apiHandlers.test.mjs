import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHandler as createTitlesHandler } from '../../api/generateTitles.js';
import { createHandler as createTrackHandler } from '../../api/track.js';
import { authorizeJobRead, buildUpstreamRequest, handler as looneyHandler, proxyUpstreamResponse } from '../../api/looney-check.js';
import { handler as infoHandler } from '../../api/info.js';
import { handler as downloadHandler } from '../../api/download.js';
import { mintJobCapability, verifyJobCapability } from '../../api/_security/jobCapability.js';
import { clearMemoryRateLimits } from '../../api/_security/rateLimit.js';

const ENV = {
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  LOONEY_JOB_CAPABILITY_SECRET: 'job-secret-with-enough-entropy',
};
const request = (method, url, { headers = {}, body } = {}) => ({
  method,
  url,
  headers: { host: 'renderdragon.org', 'x-vercel-ip': '203.0.113.20', ...headers },
  body,
});
const jsonResponse = (body, status) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
});

beforeEach(() => clearMemoryRateLimits());

test('title handler requires authorization and bounds upstream failures', async () => {
  let upstreamCalls = 0;
  const denied = createTitlesHandler({
    env: { OPENROUTER_API_KEY: 'openrouter-key' },
    authorizeApiRequest: async () => ({ response: jsonResponse({ error: 'auth' }, 401) }),
    fetchImpl: async () => { upstreamCalls += 1; throw new Error('must not run'); },
  });
  const deniedResponse = await denied(request('POST', 'https://renderdragon.org/api/generateTitles', {
    body: { description: 'A video', creativity: 50 },
  }));
  assert.equal(deniedResponse.status, 401);
  assert.equal(upstreamCalls, 0);

  const handler = createTitlesHandler({
    env: { OPENROUTER_API_KEY: 'openrouter-key' },
    authorizeApiRequest: async () => ({ user: { id: 'user-1' } }),
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: '[{"title":"A title","type":"creative"}]' } }],
    }), { status: 200 }),
  });
  const response = await handler(request('POST', 'https://renderdragon.org/api/generateTitles', {
    body: { description: 'A video', creativity: 50 },
  }));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).titles, [{ id: '1', title: 'A title', type: 'creative' }]);

  const failing = createTitlesHandler({
    env: { OPENROUTER_API_KEY: 'openrouter-key' },
    authorizeApiRequest: async () => ({ user: { id: 'user-1' } }),
    fetchImpl: async () => new Response('sensitive upstream detail', { status: 500 }),
  });
  const failure = await failing(request('POST', 'https://renderdragon.org/api/generateTitles', {
    body: { description: 'A video', creativity: 50 },
  }));
  assert.equal(failure.status, 502);
  assert.equal((await failure.json()).message, 'Failed to generate titles');
});

test('analytics handler writes only for the verified user and validates before writing', async () => {
  const calls = [];
  const adminClient = { rpc: async (name, args) => { calls.push({ name, args }); return { error: null }; } };
  const handler = createTrackHandler({
    env: ENV,
    adminClient,
    authorizeApiRequest: async () => ({ user: { id: 'user-1' } }),
  });
  const payload = {
    browserId: '00000000-0000-4000-8000-000000000001',
    sessionId: '00000000-0000-4000-8000-000000000002',
    path: '/resources',
    referrer: null,
  };
  const response = await handler(request('POST', 'https://renderdragon.org/api/track', {
    headers: { 'user-agent': 'Mozilla/5.0' }, body: payload,
  }));
  assert.equal(response.status, 204);
  assert.equal(calls[0].args.p_visitor_key, 'u:user-1');
  assert.equal(calls[0].args.p_user_id, 'user-1');

  const denied = createTrackHandler({
    env: ENV,
    adminClient,
    authorizeApiRequest: async () => ({ response: jsonResponse({ error: 'auth' }, 401) }),
  });
  const deniedResponse = await denied(request('POST', 'https://renderdragon.org/api/track', {
    headers: { 'user-agent': 'Mozilla/5.0' }, body: payload,
  }));
  assert.equal(deniedResponse.status, 401);
  assert.equal(calls.length, 1);

  const invalidResponse = await handler(request('POST', 'https://renderdragon.org/api/track', {
    headers: { 'user-agent': 'Mozilla/5.0' }, body: { ...payload, path: '//evil.example' },
  }));
  assert.equal(invalidResponse.status, 400);
  assert.equal(calls.length, 1);
});

test('Looney job reads require a header capability, not a bare or query-string job ID', async () => {
  const url = 'https://renderdragon.org/api/looney-check?job_id=job-1';
  const missing = await looneyHandler(request('GET', url), { env: ENV });
  assert.equal(missing.status, 401);

  const token = mintJobCapability('job-1', { secret: ENV.LOONEY_JOB_CAPABILITY_SECRET });
  const queryOnly = await looneyHandler(request('GET', `${url}&token=${encodeURIComponent(token)}`), { env: ENV });
  assert.equal(queryOnly.status, 401);

  const invalid = await looneyHandler(request('GET', url, {
    headers: { 'x-looney-job-token': 'invalid' },
  }), { env: ENV });
  assert.equal(invalid.status, 403);
});

test('Looney capability authorization enforces durable quota and rejects expiry', async () => {
  const secret = ENV.LOONEY_JOB_CAPABILITY_SECRET;
  const token = mintJobCapability('job-1', { secret });
  const calls = [];
  const adminClient = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data: [{ allowed: true, retry_after_seconds: 60 }], error: null };
    },
  };
  const req = request('GET', 'https://renderdragon.org/api/looney-check?job_id=job-1', {
    headers: { 'x-looney-job-token': token },
  });
  const allowed = await authorizeJobRead(req, 'job-1', false, { env: ENV, adminClient });
  assert.equal(allowed.response, undefined);
  assert.equal(calls[0].args.p_buckets[0].type, 'browser');

  const deniedAdmin = { rpc: async () => ({ data: [{ allowed: false, retry_after_seconds: 60 }], error: null }) };
  const denied = await authorizeJobRead(req, 'job-1', false, { env: ENV, adminClient: deniedAdmin });
  assert.equal(denied.response.status, 429);

  const expired = mintJobCapability('job-1', { secret, now: Date.now() - 120000, ttlSeconds: 1 });
  const expiredResult = await authorizeJobRead(request('GET', req.url, {
    headers: { 'x-looney-job-token': expired },
  }), 'job-1', false, { env: ENV, adminClient });
  assert.equal(expiredResult.response.status, 403);
});

test('Looney validates file URLs before quota and mints a creator-only capability', async () => {
  await assert.rejects(
    () => buildUpstreamRequest(request('POST', 'https://renderdragon.org/api/looney-check', {
      body: { file_url: 'https://evil.example/audio.mp3' },
    })),
    /valid UploadThing or RenderDragon catalog file URL/,
  );

  const response = await proxyUpstreamResponse(
    request('POST', 'https://renderdragon.org/api/looney-check'),
    new Response(JSON.stringify({ job_id: 'job-1', status: 'queued' }), { status: 200 }),
    ENV.LOONEY_JOB_CAPABILITY_SECRET,
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status_url, '/api/looney-check?job_id=job-1');
  assert.equal(body.status_url.includes('job_token'), false);
  assert.equal(verifyJobCapability(body.job_token, 'job-1', { secret: ENV.LOONEY_JOB_CAPABILITY_SECRET }).ok, true);
});

test('YouTube demo remains static while real info/download requests require auth', async () => {
  let authCalls = 0;
  const deps = {
    authorizeApiRequest: async () => {
      authCalls += 1;
      return { response: jsonResponse({ error: 'auth' }, 401) };
    },
  };
  const demo = await infoHandler(request('GET', 'https://renderdragon.org/api/info?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ&demo=true'), deps);
  assert.equal(demo.status, 200);
  assert.equal(authCalls, 0);

  const invalid = await infoHandler(request('GET', 'https://renderdragon.org/api/info?url=https%3A%2F%2Fevil.example%2Fvideo'), deps);
  assert.equal(invalid.status, 400);
  assert.equal(authCalls, 0);

  const info = await infoHandler(request('GET', 'https://renderdragon.org/api/info?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ'), deps);
  assert.equal(info.status, 401);
  assert.equal(authCalls, 1);

  const download = await downloadHandler(request('GET', 'https://renderdragon.org/api/download?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ&itag=22'), deps);
  assert.equal(download.status, 401);
  assert.equal(authCalls, 2);

  const badItag = await downloadHandler(request('GET', 'https://renderdragon.org/api/download?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ&itag=bad'), deps);
  assert.equal(badItag.status, 400);
  assert.equal(authCalls, 2);
});

test('removed credential and quota-refund code stays removed', () => {
  for (const file of ['api/info.js', 'api/download.js']) {
    const source = fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
    assert.equal(source.includes('YT_COOKIE'), false, file);
    assert.equal(source.includes("Access-Control-Allow-Origin': '*'"), false, file);
  }
  const looney = fs.readFileSync(new URL('../../api/looney-check.js', import.meta.url), 'utf8');
  assert.equal(looney.includes('releaseRateLimit'), false);
  assert.equal(looney.includes('release_looney_check_rate_limit'), false);
});
