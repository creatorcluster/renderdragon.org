import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedOrigin } from '../../api/cors.js';

test('API CORS accepts only exact allowlist entries', () => {
  assert.equal(isAllowedOrigin('https://renderdragon.org'), true);
  assert.equal(isAllowedOrigin('http://localhost:8080'), true);
  assert.equal(isAllowedOrigin('https://renderdragon.org.evil.example'), false);
  assert.equal(isAllowedOrigin('https://evil.example'), false);
});

test('API CORS rejects null and arbitrary local-network origins', () => {
  for (const origin of ['null', 'http://127.0.0.1:9999', 'http://192.168.1.4:8080', 'http://10.0.0.1:3000', undefined, null]) {
    assert.equal(isAllowedOrigin(origin), false);
  }
});
