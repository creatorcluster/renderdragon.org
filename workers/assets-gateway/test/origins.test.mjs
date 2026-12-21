import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCors, originAllowed } from '../src/origins.ts';

const requestWithOrigin = (origin) => new Request('https://gateway.codersoft.xyz/__session', {
  headers: origin === undefined ? {} : { Origin: origin },
});

test('production origins are allowed by default and localhost is not', () => {
  for (const origin of ['https://renderdragon.org', 'https://www.renderdragon.org']) {
    assert.equal(originAllowed(origin, {}), true);
  }
  for (const origin of ['http://localhost:8080', 'http://127.0.0.1:3000', 'http://localhost:5173']) {
    assert.equal(originAllowed(origin, {}), false);
  }
});

test('local development origins require an explicit allowlist', () => {
  const env = { ALLOWED_ORIGINS: 'http://localhost:8080,http://127.0.0.1:3000' };
  assert.equal(originAllowed('http://localhost:8080', env), true);
  assert.equal(originAllowed('http://127.0.0.1:3000', env), true);
  assert.equal(originAllowed('https://renderdragon.org', env), false);
});

test('null, private-network, and lookalike origins are rejected', () => {
  for (const origin of [
    'null',
    'https://renderdragon.org.evil.example',
    'https://evil.example/?https://renderdragon.org',
    'http://192.168.1.20:8080',
    'http://10.0.0.2:3000',
    'http://[::1]:8080',
    'file://',
  ]) {
    assert.equal(originAllowed(origin, {}), false);
  }
});

test('environment allowlist is exact and empty configuration fails closed', () => {
  assert.equal(originAllowed('https://partner.example', { ALLOWED_ORIGINS: 'https://partner.example' }), true);
  assert.equal(originAllowed('https://renderdragon.org', { ALLOWED_ORIGINS: 'https://partner.example' }), false);
  assert.equal(originAllowed('https://renderdragon.org', { ALLOWED_ORIGINS: '' }), false);
});

test('credentialed CORS headers are emitted only for an allowed origin', () => {
  const allowed = buildCors(requestWithOrigin('https://renderdragon.org'), {});
  assert.equal(allowed['Access-Control-Allow-Origin'], 'https://renderdragon.org');
  assert.equal(allowed['Access-Control-Allow-Credentials'], 'true');
  assert.equal(allowed.Vary, 'Origin');

  for (const origin of ['null', 'https://evil.example', 'http://localhost:8080', undefined]) {
    const headers = buildCors(requestWithOrigin(origin), {});
    assert.equal(headers['Access-Control-Allow-Origin'], undefined);
    assert.equal(headers['Access-Control-Allow-Credentials'], undefined);
  }
});
