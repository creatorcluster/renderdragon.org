import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { corsHeaders, HttpError, readJsonBody } from '../../api/_security/http.js';
import { checkMemoryRateLimit, clearMemoryRateLimits } from '../../api/_security/rateLimit.js';
import { normalizeLooneyFileUrl, normalizeYoutubeUrl } from '../../api/_security/urlPolicy.js';
import { getJobCapabilitySecret, mintJobCapability, verifyJobCapability } from '../../api/_security/jobCapability.js';
import { authorizeApiRequest, consumeDailyLimit, resolveBearerAuth } from '../../api/_security/supabase.js';
import { parseGeneratedTitles, validateTitleInput } from '../../api/generateTitles.js';
import { validateTrackPayload } from '../../api/track.js';

const ENV = {
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
};
const request = (headers = {}, body = undefined) => ({
  method: 'POST',
  url: 'https://renderdragon.org/api/test',
  headers: { host: 'renderdragon.org', 'x-vercel-ip': '203.0.113.10', ...headers },
  body,
});

beforeEach(() => clearMemoryRateLimits());

test('CORS reflects only exact allowed origins', () => {
  assert.equal(corsHeaders(request({ origin: 'https://renderdragon.org' }))['Access-Control-Allow-Origin'], 'https://renderdragon.org');
  for (const origin of ['null', 'https://evil.example', 'http://192.168.1.2:8080']) {
    assert.equal(corsHeaders(request({ origin }))['Access-Control-Allow-Origin'], undefined);
  }
});

test('JSON reader enforces syntax and byte limits for plain objects and Requests', async () => {
  assert.deepEqual(await readJsonBody(request({}, { action: 'load' })), { action: 'load' });
  await assert.rejects(() => readJsonBody(request({}, '{bad json')), (error) => error instanceof HttpError && error.status === 400);
  await assert.rejects(() => readJsonBody(request({}, { value: 'x'.repeat(9000) }), 1024), (error) => error instanceof HttpError && error.status === 413);
  const req = new Request('https://renderdragon.org/api/test', { method: 'POST', body: JSON.stringify({ ok: true }) });
  assert.deepEqual(await readJsonBody(req), { ok: true });
});

test('memory rate limit denies excess calls and resets after the window', () => {
  assert.equal(checkMemoryRateLimit('key', 2, 1000, 0).allowed, true);
  assert.equal(checkMemoryRateLimit('key', 2, 1000, 100).allowed, true);
  assert.equal(checkMemoryRateLimit('key', 2, 1000, 200).allowed, false);
  assert.equal(checkMemoryRateLimit('key', 2, 1000, 1000).allowed, true);
});

test('Looney file URL policy allows only the existing HTTPS upload/catalog flow', () => {
  assert.equal(normalizeLooneyFileUrl('https://app.ufs.sh/f/file-key'), 'https://app.ufs.sh/f/file-key');
  assert.equal(normalizeLooneyFileUrl('https://utfs.io/f/file-key'), 'https://utfs.io/f/file-key');
  assert.equal(
    normalizeLooneyFileUrl('https://hamburger.codersoft.xyz/music/song.mp3'),
    'https://hamburger.codersoft.xyz/music/song.mp3',
  );
  assert.equal(
    normalizeLooneyFileUrl('https://cdn.example.com/audio.ogg', { LOONEY_FILE_URL_EXTRA_HOSTS: 'cdn.example.com' }),
    'https://cdn.example.com/audio.ogg',
  );
});

test('Looney file URL policy rejects SSRF, redirects, credentials and non-audio paths', () => {
  const bad = [
    'http://app.ufs.sh/f/key',
    'https://evil.example/f/key',
    'https://app.ufs.sh.evil.example/f/key',
    'https://user@app.ufs.sh/f/key',
    'https://app.ufs.sh:444/f/key',
    'https://app.ufs.sh/f/key?redirect=https://evil.example',
    'https://app.ufs.sh/not-file/key',
    'https://hamburger.codersoft.xyz/__health',
    'https://hamburger.codersoft.xyz/music/song.txt',
    'https://127.0.0.1/f/key',
    'https://[::1]/f/key',
  ];
  for (const url of bad) assert.equal(normalizeLooneyFileUrl(url), null, url);
  assert.equal(normalizeLooneyFileUrl('https://127.0.0.1/audio.mp3', { LOONEY_FILE_URL_EXTRA_HOSTS: '127.0.0.1' }), null);
});

test('YouTube policy canonicalizes supported public video URLs only', () => {
  assert.equal(normalizeYoutubeUrl('https://youtu.be/dQw4w9WgXcQ'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(
    normalizeYoutubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=abc'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  );
  assert.equal(
    normalizeYoutubeUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  );
  for (const url of [
    'http://youtube.com/watch?v=dQw4w9WgXcQ',
    'https://evil.example/watch?v=dQw4w9WgXcQ',
    'https://youtube.com@evil.example/watch?v=dQw4w9WgXcQ',
    'https://youtube.com/watch?v=short',
    'https://example.com/file.mp4',
  ]) {
    assert.equal(normalizeYoutubeUrl(url), null, url);
  }
});

test('job capabilities are signed, expiring and bound to one job', () => {
  const secret = 'test-secret-with-enough-entropy';
  const now = 1_000_000;
  const token = mintJobCapability('job-1', { secret, now, ttlSeconds: 60 });
  assert.equal(verifyJobCapability(token, 'job-1', { secret, now: now + 1000 }).ok, true);
  assert.equal(verifyJobCapability(token, 'job-2', { secret, now: now + 1000 }).ok, false);
  assert.equal(verifyJobCapability(token, 'job-1', { secret, now: now + 61_000 }).ok, false);
  const parts = token.split('.');
  parts[2] = `${parts[2][0] === 'A' ? 'B' : 'A'}${parts[2].slice(1)}`;
  assert.equal(verifyJobCapability(parts.join('.'), 'job-1', { secret, now: now + 1000 }).ok, false);
  assert.throws(() => getJobCapabilitySecret({}), /not configured/);
});

function fakeDeps({ user = { id: '00000000-0000-4000-8000-000000000001' }, quota = { allowed: true, retry_after_seconds: 60 }, rpcError = null } = {}) {
  const calls = [];
  const createClientImpl = (url, key) => ({
    auth: {
      getUser: async () => user
        ? { data: { user }, error: null }
        : { data: { user: null }, error: new Error('invalid token') },
    },
    rpc: async (name, args) => {
      calls.push({ name, args, key });
      return rpcError ? { data: null, error: rpcError } : { data: [quota], error: null };
    },
  });
  return { deps: { env: ENV, createClientImpl }, calls };
}

test('bearer auth distinguishes missing, malformed, invalid and valid tokens', async () => {
  const { deps } = fakeDeps();
  assert.equal((await resolveBearerAuth(request(), deps)).status, 'none');
  assert.equal((await resolveBearerAuth(request({ authorization: 'Basic abc' }), deps)).status, 'invalid');
  assert.equal((await resolveBearerAuth(request({ authorization: 'Bearer abc' }), deps)).status, 'ok');
  const invalid = fakeDeps({ user: null });
  assert.equal((await resolveBearerAuth(request({ authorization: 'Bearer abc' }), invalid.deps)).status, 'invalid');
});

test('API authorization rejects invalid auth before any quota write', async () => {
  const { deps, calls } = fakeDeps({ user: null });
  const result = await authorizeApiRequest(request({ authorization: 'Bearer bad' }), {
    namespace: 'test-invalid', dailyLimit: 10, ipLimitPerMinute: 10,
  }, deps);
  assert.equal(result.response.status, 401);
  assert.equal(calls.length, 0);
});

test('API authorization enforces verified-user daily quotas', async () => {
  const allowed = fakeDeps();
  const result = await authorizeApiRequest(request({ authorization: 'Bearer good' }), {
    namespace: 'test-allowed', dailyLimit: 10, ipLimitPerMinute: 10,
  }, allowed.deps);
  assert.equal(result.user.id, '00000000-0000-4000-8000-000000000001');
  assert.equal(allowed.calls[0].name, 'consume_looney_check_rate_limit');
  assert.equal(allowed.calls[0].args.p_buckets[0].type, 'account');
  assert.equal(allowed.calls[0].args.p_buckets[0].hash.includes('00000000'), false);

  const denied = fakeDeps({ quota: { allowed: false, retry_after_seconds: 120 } });
  const deniedResult = await authorizeApiRequest(request({ authorization: 'Bearer good' }), {
    namespace: 'test-denied', dailyLimit: 10, ipLimitPerMinute: 10,
  }, denied.deps);
  assert.equal(deniedResult.response.status, 429);

  const failed = fakeDeps({ rpcError: { message: 'storage down' } });
  const failedResult = await authorizeApiRequest(request({ authorization: 'Bearer good' }), {
    namespace: 'test-failed', dailyLimit: 10, ipLimitPerMinute: 10,
  }, failed.deps);
  assert.equal(failedResult.response.status, 503);
});

test('capability quotas store only a hash and can fail closed', async () => {
  const calls = [];
  const adminClient = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data: [{ allowed: true, retry_after_seconds: 30 }], error: null };
    },
  };
  const result = await consumeDailyLimit(request(), {
    namespace: 'looney-status', limit: 600, capability: 'raw-secret-token', includeIp: false,
  }, { env: ENV, adminClient });
  assert.equal(result.allowed, true);
  assert.equal(calls[0].args.p_buckets.length, 1);
  assert.equal(calls[0].args.p_buckets[0].type, 'browser');
  assert.equal(calls[0].args.p_buckets[0].hash.includes('raw-secret-token'), false);
});

test('title input and output are bounded and normalized', () => {
  assert.deepEqual(validateTitleInput({ description: '  A video  ', creativity: 50 }), { description: 'A video', creativity: 50 });
  for (const body of [
    {},
    { description: 'x'.repeat(501), creativity: 50 },
    { description: 'ok', creativity: 101 },
    { description: 'bad\u0000input', creativity: 50 },
  ]) {
    assert.throws(() => validateTitleInput(body), (error) => error instanceof HttpError && error.status === 400);
  }
  const titles = parseGeneratedTitles('```json\n[{"title":" One ","type":"creative"},{"title":"Two","type":"unknown"}]\n```');
  assert.deepEqual(titles, [
    { id: '1', title: 'One', type: 'creative' },
    { id: '2', title: 'Two', type: 'descriptive' },
  ]);
});

test('analytics payload rejects arbitrary identifiers, external paths and unsafe referrers', () => {
  const valid = {
    browserId: '00000000-0000-4000-8000-000000000001',
    sessionId: '00000000-0000-4000-8000-000000000002',
    path: '/resources?tab=music',
    referrer: 'https://renderdragon.org/',
  };
  assert.deepEqual(validateTrackPayload(valid), { ...valid, referrer: 'https://renderdragon.org/' });
  for (const payload of [
    { ...valid, browserId: 'arbitrary' },
    { ...valid, path: 'https://evil.example' },
    { ...valid, path: '//evil.example' },
    { ...valid, referrer: 'javascript:alert(1)' },
  ]) {
    assert.throws(() => validateTrackPayload(payload), (error) => error instanceof HttpError && error.status === 400);
  }
});
