import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeScopes, normalizeScopes } from '../src/scopes.ts';

test('only legacy NULL-scope internal clients and explicit wildcards are unrestricted', () => {
  assert.deepEqual(authorizeScopes(null, 'DELETE', '/admin'), { ok: true });
  assert.deepEqual(authorizeScopes(['*'], 'POST', '/anything'), { ok: true });
});

test('explicitly empty scopes fail closed', () => {
  assert.deepEqual(authorizeScopes([], 'GET', '/all'), { ok: false, reason: 'no_scopes' });
  assert.deepEqual(authorizeScopes([], 'DELETE', '/admin'), { ok: false, reason: 'no_scopes' });
});

test('scope normalization preserves only legacy NULL and fails closed on invalid data', () => {
  assert.equal(normalizeScopes(null), null);
  assert.deepEqual(normalizeScopes(['assets:read']), ['assets:read']);
  assert.deepEqual(normalizeScopes('["assets:read"]'), ['assets:read']);
  for (const value of [
    [], '[]', '', 'not-json', 'null', '{}', undefined, 42, [null, 7],
    ['assets:read', 7], '["assets:read",7]',
  ]) {
    assert.deepEqual(normalizeScopes(value), []);
  }
});

test('assets:read allows only GET and HEAD on approved read paths', () => {
  for (const method of ['GET', 'HEAD']) {
    for (const path of ['/all', '/all/1', '/categories', '/category/music', '/mcicons', '/fonts/Geist', '/music_moods']) {
      assert.deepEqual(authorizeScopes(['assets:read'], method, path), { ok: true });
    }
  }
  assert.deepEqual(authorizeScopes(['assets:read'], 'POST', '/all'), { ok: false, reason: 'read_only_scope' });
  assert.deepEqual(authorizeScopes(['assets:read'], 'DELETE', '/fonts/Geist'), { ok: false, reason: 'read_only_scope' });
});

test('unknown scopes fail closed even when combined with a supported scope', () => {
  assert.deepEqual(authorizeScopes(['assets:write'], 'GET', '/all'), { ok: false, reason: 'unknown_scope' });
  assert.deepEqual(authorizeScopes(['assets:read', 'assets:write'], 'GET', '/all'), { ok: false, reason: 'unknown_scope' });
});

test('path prefixes cannot be bypassed with lookalike paths', () => {
  for (const path of ['/alligator', '/categories-evil', '/categoryish', '/fonts.evil', '/music_moods_old', '/__admin/keys']) {
    assert.deepEqual(authorizeScopes(['assets:read'], 'GET', path), { ok: false, reason: 'path_not_allowed' });
  }
});
