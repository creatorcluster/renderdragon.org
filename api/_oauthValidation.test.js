import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAuthorization,
  pickRedirectUrl,
  normalizeRedirectBase,
  isRedirectAllowed,
  scopesAllowedByPermissions,
  sanitizeGrantedPermissions,
  getHeader,
  readJsonBody,
} from './_oauthValidation.js';

test('redirect canonicalization preserves exact origin and path', () => {
  assert.equal(normalizeRedirectBase('https://partner.example.com/callback'), 'https://partner.example.com/callback');
  assert.equal(
    normalizeRedirectBase('https://partner.example.com/callback?code=abc&state=xyz'),
    'https://partner.example.com/callback',
  );
  assert.equal(normalizeRedirectBase('http://localhost:3000/cb'), 'http://localhost:3000/cb');
  assert.equal(normalizeRedirectBase('https://x.com:443/cb'), 'https://x.com/cb');
  assert.equal(normalizeRedirectBase('https://x.com/cb/'), 'https://x.com/cb/');
});

test('redirect canonicalization rejects unsafe and parser-repaired URLs', () => {
  for (const url of [
    'javascript:alert(1)',
    'ftp://example.com/cb',
    'https://partner.example.com@evil.com/cb',
    'https:///cb',
    'https:/cb',
    'https://example.com/cb#frag',
    'https://example.com\\@evil.com/cb',
    'not a url',
    '',
    null,
  ]) {
    assert.equal(normalizeRedirectBase(url), null, String(url));
  }
});

test('redirect allowlist is exact and does not discard registered queries', () => {
  const allowlist = ['https://partner.example.com/callback'];
  assert.equal(isRedirectAllowed('https://partner.example.com/callback', allowlist), true);
  assert.equal(isRedirectAllowed('https://partner.example.com/callback?code=abc&state=xyz', allowlist), true);
  for (const candidate of [
    'https://partner.example.com/other',
    'https://evil.example.com/callback',
    'https://sub.partner.example.com/callback',
    'https://partner.example.com:8443/callback',
    'https://partner.example.com/callback/',
    'http://partner.example.com/callback',
    'https://partner.example.com@evil.com/callback',
    'javascript:alert(1)',
    'https:///callback',
  ]) {
    assert.equal(isRedirectAllowed(candidate, allowlist), false, candidate);
  }
  assert.equal(isRedirectAllowed('https://partner.example.com/callback', []), false);
  assert.equal(isRedirectAllowed('https://partner.example.com/callback', null), false);
  assert.equal(
    isRedirectAllowed('https://partner.example.com/callback?code=1', ['https://partner.example.com/callback?fixed=1']),
    false,
  );
  assert.equal(isRedirectAllowed('http://localhost:3000/cb?code=1', ['http://localhost:3000/cb']), true);
});

test('scope mapping denies unsupported or unregistered permissions', () => {
  assert.equal(scopesAllowedByPermissions(['openid'], []).ok, true);
  assert.equal(scopesAllowedByPermissions(['openid', 'profile'], []).ok, false);
  assert.equal(scopesAllowedByPermissions(['openid', 'profile'], ['profile']).ok, true);
  assert.equal(scopesAllowedByPermissions(['email'], ['profile']).ok, false);
  assert.equal(scopesAllowedByPermissions(['openid', 'profile', 'email'], ['profile', 'email']).ok, true);
  assert.equal(scopesAllowedByPermissions(['admin'], ['profile', 'email']).ok, false);
  assert.equal(scopesAllowedByPermissions(['phone'], ['profile', 'email']).ok, false);
  assert.equal(scopesAllowedByPermissions([], []).ok, true);
});

test('granted permissions are server-sanitized', () => {
  assert.deepEqual(sanitizeGrantedPermissions(['profile', 'admin', 'email']), ['profile', 'email']);
  assert.deepEqual(sanitizeGrantedPermissions(['email', 'email', 'profile']), ['email', 'profile']);
  assert.deepEqual(sanitizeGrantedPermissions(['email']), ['profile', 'email']);
  assert.deepEqual(sanitizeGrantedPermissions([]), ['profile']);
  assert.deepEqual(sanitizeGrantedPermissions(null), ['profile']);
});

test('authorization payload normalization handles pending and auto-approve shapes', () => {
  const pending = normalizeAuthorization('auth-1', {
    authorization_id: 'auth-1',
    redirect_uri: 'https://partner.example.com/callback',
    client: { id: 'client-1', name: 'Partner App', logo_uri: 'https://partner.example.com/logo.png' },
    user: { id: 'user-1', email: 'user@example.com' },
    scope: 'openid profile email',
  });
  assert.equal(pending.clientId, 'client-1');
  assert.equal(pending.redirectUri, 'https://partner.example.com/callback');
  assert.deepEqual(pending.scopes, ['openid', 'profile', 'email']);
  assert.equal(pending.userId, 'user-1');
  assert.equal(pending.responseAuthorizationId, 'auth-1');

  const auto = normalizeAuthorization('auth-2', { redirect_url: 'https://partner.example.com/callback?code=abc' });
  assert.equal(auto.redirectUrl, 'https://partner.example.com/callback?code=abc');
  assert.equal(auto.clientId, null);
  assert.deepEqual(auto.scopes, []);
  assert.equal(pickRedirectUrl({ redirect_url: 'https://x.com/cb?code=1' }), 'https://x.com/cb?code=1');
  assert.equal(pickRedirectUrl({}), null);
});

test('header and body adapters support Express and Web Request shapes', async () => {
  assert.equal(getHeader({ headers: { Authorization: 'Bearer x' } }, 'authorization'), 'Bearer x');
  assert.equal(getHeader({ headers: new Headers({ authorization: 'Bearer y' }) }, 'authorization'), 'Bearer y');
  assert.equal(getHeader({}, 'authorization'), undefined);
  assert.deepEqual(await readJsonBody({ body: { action: 'load' } }), { action: 'load' });
  assert.deepEqual(await readJsonBody({ body: '{"action":"load"}' }), { action: 'load' });
  assert.deepEqual(await readJsonBody({ body: 'not json' }), {});
  assert.deepEqual(await readJsonBody({ json: async () => ({ action: 'decide' }) }), { action: 'decide' });
});
