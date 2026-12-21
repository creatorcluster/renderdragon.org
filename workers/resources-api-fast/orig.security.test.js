// Regression tests for the resources-api-fast legacy Worker security fixes.
// Run from the repo root:
//   node --test workers/resources-api-fast/orig.security.test.js
//
// Covers the audit findings:
//   1. missing ADMIN_KEY fails closed on every admin/UI/credits/cache route
//   2. API_KEY never authorizes admin routes and never reveals ADMIN_KEY
//   3. no raw ADMIN_KEY/API_KEY in generated HTML, JavaScript, query strings,
//      URLs, cookies or logs; browser admin auth is an opaque, signed,
//      expiring HttpOnly Secure SameSite=Strict session cookie minted by
//      POST /ui/login
//   4. rate limiting fails closed (clear 503) on limiter errors or
//      missing/unavailable KV for protected routes, while public catalog
//      reads keep working
//
// Uses only node:test + node:assert (no new dependencies). Requires Node >= 20
// (global Request/Response/Headers/URL/TextEncoder/webcrypto/btoa).

import { test, after } from "node:test";
import assert from "node:assert/strict";
import worker from "./orig.js";
import fastPath from "./index.js";

// ---------------------------------------------------------------------------
// Cloudflare-only globals stubbed for Node
// ---------------------------------------------------------------------------
const cacheStore = new Map();
globalThis.caches = {
  default: {
    async match(req) {
      const key = typeof req === "string" ? req : req.url;
      const hit = cacheStore.get(key);
      return hit ? hit.clone() : undefined;
    },
    async put(req, res) {
      const key = typeof req === "string" ? req : req.url;
      cacheStore.set(key, res && typeof res.clone === "function" ? res.clone() : res);
    },
  },
};

let fetchStub = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (...args) => {
  if (fetchStub) return fetchStub(...args);
  throw new Error("unexpected network call in test: " + String(args[0]?.url ?? args[0]));
};
after(() => {
  globalThis.fetch = realFetch;
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const ADMIN = "test-admin-key-123";
const API = "test-api-key-456";
const WEBHOOK_SECRET = "test-webhook-secret";
const JSON_H = { "Content-Type": "application/json" };
const WEB_UI_MARKER = "View and edit credits"; // unique to the admin web UI
const LOGIN_MARKER = "Unlock UI"; // unique to the login page

const pending = [];
const ctx = {
  waitUntil(p) {
    pending.push(Promise.resolve(p).catch(() => {}));
  },
};
async function drain() {
  while (pending.length) await Promise.all(pending.splice(0));
}

function makeKV(initial = {}) {
  const store = new Map(Object.entries(initial));
  const puts = [];
  return {
    store,
    puts,
    async get(key, type) {
      const v = store.get(key);
      if (v === undefined) return null;
      return type === "json" ? JSON.parse(v) : v;
    },
    async put(key, value, opts) {
      puts.push({ key, value: String(value), opts });
      store.set(key, String(value));
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

function makeEnv(overrides = {}) {
  return Object.assign(
    {
      ADMIN_KEY: ADMIN,
      API_KEY: API,
      WEBHOOK_SECRET,
      CREDITS_KV: makeKV(),
      RESOURCES_KV: makeKV(),
      RATE_LIMITER: { async limit() { return { success: true }; } },
    },
    overrides,
  );
}

let ipCounter = 0;
function makeRequest(path, opts = {}) {
  const headers = Object.assign({ "cf-connecting-ip": `10.0.0.${++ipCounter}` }, opts.headers || {});
  const init = { method: opts.method || "GET", headers };
  if (opts.body !== undefined) init.body = opts.body;
  return new Request(`https://assets.example.test${path}`, init);
}

function getSetCookie(res) {
  const direct = res.headers.get("set-cookie");
  if (direct) return direct;
  if (typeof res.headers.getSetCookie === "function") {
    const all = res.headers.getSetCookie();
    return all.length ? all[0] : null;
  }
  return null;
}

function cookiePair(res) {
  const c = getSetCookie(res);
  return c ? c.split(";")[0] : null;
}

async function login(env, password, fetchImpl = worker) {
  return fetchImpl.fetch(
    makeRequest("/ui/login", { method: "POST", headers: JSON_H, body: JSON.stringify({ password }) }),
    env,
    ctx,
  );
}

function b64url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

// Replicates the worker's session KDF to forge tokens (expiry / rotation tests).
async function forgeToken(adminKey, expiresOffsetSeconds) {
  const enc = new TextEncoder();
  const root = await crypto.subtle.importKey("raw", enc.encode(adminKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derived = await crypto.subtle.sign("HMAC", root, enc.encode("resources-api-fast/session-v1"));
  const key = await crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const payload = `v1.${Math.floor(Date.now() / 1000) + expiresOffsetSeconds}.${"ab".repeat(16)}`;
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
  return `${payload}.${b64url(sig)}`;
}

const emptyTreeFetch = async () =>
  new Response(JSON.stringify({ tree: [] }), { status: 200, headers: JSON_H });

const brokenLimiter = {
  async limit() {
    throw new Error("limiter down");
  },
};

// ---------------------------------------------------------------------------
// A. missing ADMIN_KEY fails closed on every admin/UI/credits/cache route
// ---------------------------------------------------------------------------
test("A1 no ADMIN_KEY: GET /ui -> 503", async () => {
  const res = await worker.fetch(makeRequest("/ui"), makeEnv({ ADMIN_KEY: undefined }), ctx);
  assert.equal(res.status, 503);
});

test("A2 no ADMIN_KEY: GET /ui with Bearer header -> 503", async () => {
  const res = await worker.fetch(
    makeRequest("/ui", { headers: { Authorization: `Bearer ${ADMIN}` } }),
    makeEnv({ ADMIN_KEY: undefined }),
    ctx,
  );
  assert.equal(res.status, 503);
});

test("A3 no ADMIN_KEY: GET /api/credits -> 503", async () => {
  const res = await worker.fetch(makeRequest("/api/credits"), makeEnv({ ADMIN_KEY: undefined }), ctx);
  assert.equal(res.status, 503);
});

test("A4 no ADMIN_KEY: GET /api/credits?key=... -> 503 (never anonymous)", async () => {
  const res = await worker.fetch(makeRequest(`/api/credits?key=${ADMIN}`), makeEnv({ ADMIN_KEY: undefined }), ctx);
  assert.equal(res.status, 503);
});

test("A5 no ADMIN_KEY: POST /api/credits -> 503", async () => {
  const res = await worker.fetch(
    makeRequest("/api/credits", { method: "POST", headers: JSON_H, body: JSON.stringify({ category: "fonts", path: "a.ttf", credit: "x" }) }),
    makeEnv({ ADMIN_KEY: undefined }),
    ctx,
  );
  assert.equal(res.status, 503);
});

test("A6 no ADMIN_KEY: DELETE /api/credits -> 503", async () => {
  const res = await worker.fetch(
    makeRequest("/api/credits", { method: "DELETE", headers: JSON_H, body: JSON.stringify({ category: "fonts", path: "a.ttf" }) }),
    makeEnv({ ADMIN_KEY: undefined }),
    ctx,
  );
  assert.equal(res.status, 503);
});

test("A7 no ADMIN_KEY: POST /api/cache/purge -> 503", async () => {
  const res = await worker.fetch(makeRequest("/api/cache/purge", { method: "POST" }), makeEnv({ ADMIN_KEY: undefined }), ctx);
  assert.equal(res.status, 503);
});

test("A8 no ADMIN_KEY: POST /ui/login -> 503", async () => {
  const res = await login(makeEnv({ ADMIN_KEY: undefined }), ADMIN);
  assert.equal(res.status, 503);
});

test("A9 no ADMIN_KEY: GET /ui/ (trailing slash) -> 503", async () => {
  const res = await worker.fetch(makeRequest("/ui/"), makeEnv({ ADMIN_KEY: undefined }), ctx);
  assert.equal(res.status, 503);
});

test("A10 no ADMIN_KEY: public GET / and /docs still work", async () => {
  const env = makeEnv({ ADMIN_KEY: undefined });
  assert.equal((await worker.fetch(makeRequest("/"), env, ctx)).status, 200);
  assert.equal((await worker.fetch(makeRequest("/docs"), env, ctx)).status, 200);
});

// ---------------------------------------------------------------------------
// B. API_KEY never authorizes admin routes and never reveals ADMIN_KEY
// ---------------------------------------------------------------------------
test("B1 API_KEY Bearer GET /api/credits -> 401", async () => {
  const res = await worker.fetch(makeRequest("/api/credits", { headers: { Authorization: `Bearer ${API}` } }), makeEnv(), ctx);
  assert.equal(res.status, 401);
});

test("B2 API_KEY in query string GET /api/credits -> 401", async () => {
  const res = await worker.fetch(makeRequest(`/api/credits?key=${API}`), makeEnv(), ctx);
  assert.equal(res.status, 401);
});

test("B3 API_KEY Bearer POST /api/credits -> 401", async () => {
  const res = await worker.fetch(
    makeRequest("/api/credits", { method: "POST", headers: Object.assign({ Authorization: `Bearer ${API}` }, JSON_H), body: JSON.stringify({ category: "fonts", path: "a.ttf", credit: "x" }) }),
    makeEnv(),
    ctx,
  );
  assert.equal(res.status, 401);
});

test("B4 API_KEY Bearer DELETE /api/credits -> 401", async () => {
  const res = await worker.fetch(
    makeRequest("/api/credits", { method: "DELETE", headers: Object.assign({ Authorization: `Bearer ${API}` }, JSON_H), body: JSON.stringify({ category: "fonts", path: "a.ttf" }) }),
    makeEnv(),
    ctx,
  );
  assert.equal(res.status, 401);
});

test("B5 API_KEY Bearer POST /api/cache/purge -> 401", async () => {
  const res = await worker.fetch(makeRequest("/api/cache/purge", { method: "POST", headers: { Authorization: `Bearer ${API}` } }), makeEnv(), ctx);
  assert.equal(res.status, 401);
});

test("B6 API_KEY Bearer GET /ui -> login page, no keys in HTML", async () => {
  const res = await worker.fetch(makeRequest("/ui", { headers: { Authorization: `Bearer ${API}` } }), makeEnv(), ctx);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes(LOGIN_MARKER), "expected the login page");
  assert.ok(!html.includes(WEB_UI_MARKER), "web UI must not be served to API_KEY");
  assert.ok(!html.includes(ADMIN), "HTML must not contain ADMIN_KEY");
  assert.ok(!html.includes(API), "HTML must not contain API_KEY");
});

test("B7 GET /ui?key=API_KEY -> login page, no keys in HTML", async () => {
  const res = await worker.fetch(makeRequest(`/ui?key=${API}`), makeEnv(), ctx);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes(LOGIN_MARKER));
  assert.ok(!html.includes(WEB_UI_MARKER));
  assert.ok(!html.includes(ADMIN));
  assert.ok(!html.includes(API));
});

test("B8 ADMIN_KEY in query string -> 401 (query-string auth removed)", async () => {
  const res = await worker.fetch(makeRequest(`/api/credits?key=${ADMIN}`), makeEnv(), ctx);
  assert.equal(res.status, 401);
});

// ---------------------------------------------------------------------------
// C. POST /ui/login mints an opaque, signed, expiring, hardened session cookie
// ---------------------------------------------------------------------------
test("C1 wrong password -> 401 and no Set-Cookie", async () => {
  const res = await login(makeEnv(), "wrong-password");
  assert.equal(res.status, 401);
  assert.equal(getSetCookie(res), null);
});

test("C2 invalid JSON body -> 400", async () => {
  const res = await worker.fetch(makeRequest("/ui/login", { method: "POST", headers: JSON_H, body: "not-json{" }), makeEnv(), ctx);
  assert.equal(res.status, 400);
});

test("C3 correct password -> 200 + opaque HttpOnly Secure SameSite=Strict cookie", async () => {
  const res = await login(makeEnv(), ADMIN);
  assert.equal(res.status, 200);
  const cookie = getSetCookie(res);
  assert.ok(cookie, "Set-Cookie missing");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.match(cookie, /Max-Age=3600/i);
  assert.ok(!cookie.includes(ADMIN), "cookie must not contain ADMIN_KEY");
  assert.ok(!cookie.includes(API), "cookie must not contain API_KEY");
  const value = cookie.split(";")[0].split("=").slice(1).join("=");
  assert.match(value, /^v1\.\d+\.[0-9a-f]{32}\.[A-Za-z0-9_-]+$/, "token must be opaque (v1.<exp>.<nonce>.<sig>)");
  const body = await res.text();
  assert.ok(!body.includes(ADMIN) && !body.includes(API), "login response body must not contain keys");
});

test("C4 session cookie -> GET /ui serves the web UI with no keys embedded", async () => {
  const env = makeEnv();
  const pair = cookiePair(await login(env, ADMIN));
  assert.ok(pair, "no session cookie");
  const res = await worker.fetch(makeRequest("/ui", { headers: { Cookie: pair } }), env, ctx);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes(WEB_UI_MARKER), "expected the admin web UI");
  assert.ok(!html.includes(ADMIN), "web UI HTML must not contain ADMIN_KEY");
  assert.ok(!html.includes(API), "web UI HTML must not contain API_KEY");
  assert.ok(!html.includes("?key="), "web UI HTML must not contain key query params");
  assert.ok(!html.includes("keyParam"), "web UI JS must not reference keyParam");
});

test("C5 session cookie -> GET /api/credits 200", async () => {
  const env = makeEnv();
  const pair = cookiePair(await login(env, ADMIN));
  const res = await worker.fetch(makeRequest("/api/credits", { headers: { Cookie: pair } }), env, ctx);
  assert.equal(res.status, 200);
});

test("C6 session cookie -> POST /api/credits 200 and persists the credit", async () => {
  const env = makeEnv();
  const pair = cookiePair(await login(env, ADMIN));
  const res = await worker.fetch(
    makeRequest("/api/credits", { method: "POST", headers: Object.assign({ Cookie: pair }, JSON_H), body: JSON.stringify({ category: "fonts", path: "a.ttf", credit: "alice" }) }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
  const stored = env.CREDITS_KV.store.get("credits");
  assert.ok(stored && stored.includes("alice"), "credit was not persisted");
});

test("C7 session cookie -> DELETE /api/credits 200", async () => {
  const env = makeEnv();
  env.CREDITS_KV = makeKV({ credits: JSON.stringify({ "fonts:a.ttf": "alice" }) });
  const pair = cookiePair(await login(env, ADMIN));
  const res = await worker.fetch(
    makeRequest("/api/credits", { method: "DELETE", headers: Object.assign({ Cookie: pair }, JSON_H), body: JSON.stringify({ category: "fonts", path: "a.ttf" }) }),
    env,
    ctx,
  );
  assert.equal(res.status, 200);
});

test("C8 GET /ui/login -> 405", async () => {
  const res = await worker.fetch(makeRequest("/ui/login"), makeEnv(), ctx);
  assert.equal(res.status, 405);
});

test("C9 GET /ui with a valid session does not mint or echo keys in cookies", async () => {
  const env = makeEnv();
  const pair = cookiePair(await login(env, ADMIN));
  const res = await worker.fetch(makeRequest("/ui", { headers: { Cookie: pair } }), env, ctx);
  assert.equal(res.status, 200);
  const setCookie = getSetCookie(res);
  assert.ok(!setCookie || (!setCookie.includes(ADMIN) && !setCookie.includes(API)), "GET /ui must not set a key-bearing cookie");
});

// ---------------------------------------------------------------------------
// D. session tokens are verified (signature, expiry, key rotation)
// ---------------------------------------------------------------------------
test("D1 tampered signature -> 401 and login page", async () => {
  const env = makeEnv();
  const pair = cookiePair(await login(env, ADMIN));
  const token = pair.split("=").slice(1).join("=");
  const parts = token.split(".");
  const sig = parts[3];
  const flipped = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
  const bad = "docs_session=" + parts.slice(0, 3).join(".") + "." + flipped;
  const res = await worker.fetch(makeRequest("/api/credits", { headers: { Cookie: bad } }), env, ctx);
  assert.equal(res.status, 401);
  const ui = await worker.fetch(makeRequest("/ui", { headers: { Cookie: bad } }), env, ctx);
  const html = await ui.text();
  assert.ok(html.includes(LOGIN_MARKER), "expected the login page");
  assert.ok(!html.includes(WEB_UI_MARKER), "web UI must not be served to a tampered session");
});

test("D2 expired token -> 401", async () => {
  const env = makeEnv();
  const token = await forgeToken(ADMIN, -3600);
  const res = await worker.fetch(makeRequest("/api/credits", { headers: { Cookie: `docs_session=${token}` } }), env, ctx);
  assert.equal(res.status, 401);
});

test("D3 garbage cookie -> 401", async () => {
  const res = await worker.fetch(makeRequest("/api/credits", { headers: { Cookie: "docs_session=garbage" } }), makeEnv(), ctx);
  assert.equal(res.status, 401);
});

test("D4 session invalid after ADMIN_KEY rotation -> 401", async () => {
  const env1 = makeEnv({ ADMIN_KEY: "key-one" });
  const pair = cookiePair(await login(env1, "key-one"));
  const env2 = makeEnv({ ADMIN_KEY: "key-two" });
  const res = await worker.fetch(makeRequest("/api/credits", { headers: { Cookie: pair } }), env2, ctx);
  assert.equal(res.status, 401);
});

// ---------------------------------------------------------------------------
// E. server-to-server admin auth via Authorization header still works
// ---------------------------------------------------------------------------
test("E1 Bearer ADMIN_KEY GET /api/credits -> 200", async () => {
  const res = await worker.fetch(makeRequest("/api/credits", { headers: { Authorization: `Bearer ${ADMIN}` } }), makeEnv(), ctx);
  assert.equal(res.status, 200);
});

test("E2 raw ADMIN_KEY Authorization header (no Bearer prefix) -> 401", async () => {
  const res = await worker.fetch(makeRequest("/api/credits", { headers: { Authorization: ADMIN } }), makeEnv(), ctx);
  assert.equal(res.status, 401);
});

test("E3 Bearer ADMIN_KEY POST /api/credits -> 200", async () => {
  const res = await worker.fetch(
    makeRequest("/api/credits", { method: "POST", headers: Object.assign({ Authorization: `Bearer ${ADMIN}` }, JSON_H), body: JSON.stringify({ category: "fonts", path: "a.ttf", credit: "bob" }) }),
    makeEnv(),
    ctx,
  );
  assert.equal(res.status, 200);
});

test("E4 Bearer ADMIN_KEY POST /api/cache/purge -> 200", async () => {
  fetchStub = emptyTreeFetch;
  try {
    const res = await worker.fetch(makeRequest("/api/cache/purge", { method: "POST", headers: { Authorization: `Bearer ${ADMIN}` } }), makeEnv(), ctx);
    assert.equal(res.status, 200);
  } finally {
    fetchStub = null;
  }
});

test("E5 Bearer ADMIN_KEY GET /ui -> web UI without keys in HTML", async () => {
  const res = await worker.fetch(makeRequest("/ui", { headers: { Authorization: `Bearer ${ADMIN}` } }), makeEnv(), ctx);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes(WEB_UI_MARKER));
  assert.ok(!html.includes(ADMIN), "HTML must not contain ADMIN_KEY");
});

// ---------------------------------------------------------------------------
// F. rate limiting fails closed on protected routes, public reads stay up
// ---------------------------------------------------------------------------
test("F1 limiter error: GET /api/credits -> 503", async () => {
  const res = await worker.fetch(makeRequest("/api/credits"), makeEnv({ RATE_LIMITER: brokenLimiter }), ctx);
  assert.equal(res.status, 503);
});

test("F2 limiter error: POST /ui/login -> 503", async () => {
  const res = await login(makeEnv({ RATE_LIMITER: brokenLimiter }), ADMIN);
  assert.equal(res.status, 503);
});

test("F3 limiter error: GET /ui -> 503", async () => {
  const res = await worker.fetch(makeRequest("/ui"), makeEnv({ RATE_LIMITER: brokenLimiter }), ctx);
  assert.equal(res.status, 503);
});

test("F4 limiter error: POST /api/webhook -> 503", async () => {
  const res = await worker.fetch(makeRequest("/api/webhook", { method: "POST", headers: JSON_H, body: "{}" }), makeEnv({ RATE_LIMITER: brokenLimiter }), ctx);
  assert.equal(res.status, 503);
});

test("F5 limiter error: POST /api/cache/purge -> 503", async () => {
  const res = await worker.fetch(makeRequest("/api/cache/purge", { method: "POST" }), makeEnv({ RATE_LIMITER: brokenLimiter }), ctx);
  assert.equal(res.status, 503);
});

test("F6 limiter error: public GET / -> 200 (catalog stays up)", async () => {
  const res = await worker.fetch(makeRequest("/"), makeEnv({ RATE_LIMITER: brokenLimiter }), ctx);
  assert.equal(res.status, 200);
});

test("F7 limiter error: public GET /docs -> 200", async () => {
  const res = await worker.fetch(makeRequest("/docs"), makeEnv({ RATE_LIMITER: brokenLimiter }), ctx);
  assert.equal(res.status, 200);
});

test("F8 no RATE_LIMITER and no CREDITS_KV: GET /api/credits -> 503", async () => {
  const res = await worker.fetch(makeRequest("/api/credits"), makeEnv({ RATE_LIMITER: undefined, CREDITS_KV: undefined }), ctx);
  assert.equal(res.status, 503);
});

test("F9 no RATE_LIMITER and no CREDITS_KV: public GET / -> 200", async () => {
  const res = await worker.fetch(makeRequest("/"), makeEnv({ RATE_LIMITER: undefined, CREDITS_KV: undefined }), ctx);
  assert.equal(res.status, 200);
});

test("F10 KV fallback unavailable: GET /api/credits -> 503", async () => {
  const badKV = {
    async get() { throw new Error("kv down"); },
    async put() { throw new Error("kv down"); },
  };
  const res = await worker.fetch(makeRequest("/api/credits"), makeEnv({ RATE_LIMITER: undefined, CREDITS_KV: badKV }), ctx);
  assert.equal(res.status, 503);
});

test("F11 KV fallback unavailable: public GET / -> 200", async () => {
  const badKV = {
    async get() { throw new Error("kv down"); },
    async put() { throw new Error("kv down"); },
  };
  const res = await worker.fetch(makeRequest("/"), makeEnv({ RATE_LIMITER: undefined, CREDITS_KV: badKV }), ctx);
  assert.equal(res.status, 200);
});

test("F12 over limit -> 429 on public and protected routes", async () => {
  const env = makeEnv({ RATE_LIMITER: { async limit() { return { success: false }; } } });
  assert.equal((await worker.fetch(makeRequest("/"), env, ctx)).status, 429);
  assert.equal((await worker.fetch(makeRequest("/api/credits"), env, ctx)).status, 429);
});

test("F13 KV fallback limiter still works when RATE_LIMITER is absent", async () => {
  const res = await worker.fetch(makeRequest("/"), makeEnv({ RATE_LIMITER: undefined }), ctx);
  assert.equal(res.status, 200);
});

// ---------------------------------------------------------------------------
// G. no raw keys in audit logs or console output
// ---------------------------------------------------------------------------
test("G1 audit log (CREDITS_KV) contains no raw keys", async () => {
  const env = makeEnv();
  await login(env, ADMIN);
  await login(env, "wrong");
  await worker.fetch(makeRequest("/ui"), env, ctx);
  await worker.fetch(makeRequest(`/api/credits?key=${ADMIN}`), env, ctx);
  await worker.fetch(makeRequest("/api/credits", { headers: { Authorization: `Bearer ${API}` } }), env, ctx);
  await worker.fetch(makeRequest("/api/credits", { headers: { Authorization: `Bearer ${ADMIN}` } }), env, ctx);
  await drain();
  const blob = JSON.stringify(env.CREDITS_KV.puts);
  assert.ok(!blob.includes(ADMIN), "ADMIN_KEY found in audit log entries");
  assert.ok(!blob.includes(API), "API_KEY found in audit log entries");
  assert.ok(env.CREDITS_KV.puts.some((p) => p.key.startsWith("audit:")), "expected audit entries to exist");
});

test("G2 console output contains no raw keys", async () => {
  const lines = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = (...a) => lines.push(a.map(String).join(" "));
  console.warn = (...a) => lines.push(a.map(String).join(" "));
  console.error = (...a) => lines.push(a.map(String).join(" "));
  try {
    const env = makeEnv({ RATE_LIMITER: brokenLimiter });
    await worker.fetch(makeRequest("/"), env, ctx); // public path logs a warning
    await worker.fetch(makeRequest("/api/credits"), env, ctx); // 503 path
    await login(makeEnv(), "wrong");
    await drain();
  } finally {
    console.log = orig.log;
    console.warn = orig.warn;
    console.error = orig.error;
  }
  const blob = lines.join("\n");
  assert.ok(!blob.includes(ADMIN), "ADMIN_KEY found in console output");
  assert.ok(!blob.includes(API), "API_KEY found in console output");
});

// ---------------------------------------------------------------------------
// H. the index.js fast path still enforces everything (falls through to orig)
// ---------------------------------------------------------------------------
test("H1 fast path /all: KV build MISS then cache HIT", async () => {
  const env = makeEnv();
  env.RESOURCES_KV = makeKV({ "category:fonts": JSON.stringify([{ id: 1, title: "F", filename: "f.ttf" }]) });
  const r1 = await fastPath.fetch(makeRequest("/all"), env, ctx);
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get("x-cache"), "MISS");
  assert.ok((await r1.text()).includes('"source":"kv"'));
  await drain();
  const r2 = await fastPath.fetch(makeRequest("/all"), env, ctx);
  assert.equal(r2.headers.get("x-cache"), "HIT");
  assert.ok((await r2.text()).includes('"source":"kv"'));
});

test("H2 fast path /category/fonts -> 200 kv-cache", async () => {
  const env = makeEnv();
  env.RESOURCES_KV = makeKV({ "category:fonts": JSON.stringify([{ id: 1 }]) });
  const res = await fastPath.fetch(makeRequest("/category/fonts"), env, ctx);
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes('"source":"kv-cache"'));
});

test("H3 fast path: /api/credits without auth -> 401", async () => {
  const res = await fastPath.fetch(makeRequest("/api/credits"), makeEnv(), ctx);
  assert.equal(res.status, 401);
});

test("H4 fast path: POST /ui/login with wrong password -> 401", async () => {
  const res = await login(makeEnv(), "wrong", fastPath);
  assert.equal(res.status, 401);
});

test("H5 fast path: no ADMIN_KEY -> /api/credits 503", async () => {
  const res = await fastPath.fetch(makeRequest("/api/credits"), makeEnv({ ADMIN_KEY: undefined }), ctx);
  assert.equal(res.status, 503);
});

test("H6 fast path: limiter down -> /api/credits 503", async () => {
  const res = await fastPath.fetch(makeRequest("/api/credits"), makeEnv({ RATE_LIMITER: brokenLimiter }), ctx);
  assert.equal(res.status, 503);
});

// ---------------------------------------------------------------------------
// I. webhook HMAC auth unchanged
// ---------------------------------------------------------------------------
test("I1 webhook with invalid signature -> 401", async () => {
  const res = await worker.fetch(
    makeRequest("/api/webhook", { method: "POST", headers: Object.assign({ "x-hub-signature-256": "sha256=deadbeef" }, JSON_H), body: "{}" }),
    makeEnv(),
    ctx,
  );
  assert.equal(res.status, 401);
});

test("I2 webhook with valid signature -> 200", async () => {
  fetchStub = emptyTreeFetch;
  try {
    const env = makeEnv();
    const bodyText = JSON.stringify({ ref: "refs/heads/main" });
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(bodyText)));
    const hexSig = Buffer.from(sig).toString("hex");
    const res = await worker.fetch(
      makeRequest("/api/webhook", { method: "POST", headers: Object.assign({ "x-hub-signature-256": `sha256=${hexSig}` }, JSON_H), body: bodyText }),
      env,
      ctx,
    );
    assert.equal(res.status, 200);
  } finally {
    fetchStub = null;
  }
});

// ---------------------------------------------------------------------------
// J. docs no longer advertise query-string keys
// ---------------------------------------------------------------------------
test("J1 /docs no longer advertises query-key auth", async () => {
  const res = await worker.fetch(makeRequest("/docs"), makeEnv(), ctx);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(!text.includes("?key=<API_KEY>"), "docs must not advertise ?key=");
  assert.ok(!text.includes("Query Parameter"), "docs must not list a query-parameter auth method");
  assert.ok(text.includes("Bearer <ADMIN_KEY>"), "docs should document the bearer admin header");
});

test("J2 /docs/openapi.yaml uses a header bearer scheme and documents /ui/login", async () => {
  const res = await worker.fetch(makeRequest("/docs/openapi.yaml"), makeEnv(), ctx);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(!text.includes("in: query"), "openapi must not use a query apiKey scheme");
  assert.ok(!text.includes("ApiKeyAuth"), "openapi must not reference ApiKeyAuth");
  assert.ok(text.includes("AdminBearer"), "openapi should define AdminBearer");
  assert.ok(text.includes("/ui/login"), "openapi should document /ui/login");
});

// ---------------------------------------------------------------------------
// K. public behavior preserved
// ---------------------------------------------------------------------------
test("K1 GET / -> 200", async () => {
  const res = await worker.fetch(makeRequest("/"), makeEnv(), ctx);
  assert.equal(res.status, 200);
});

test("K2 GET /ui unauthenticated -> login page (200), no keys", async () => {
  const res = await worker.fetch(makeRequest("/ui"), makeEnv(), ctx);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes(LOGIN_MARKER));
  assert.ok(!html.includes(WEB_UI_MARKER));
  assert.ok(!html.includes(ADMIN));
});

test("K3 OPTIONS preflight -> 200 with CORS headers", async () => {
  const res = await worker.fetch(makeRequest("/all", { method: "OPTIONS" }), makeEnv(), ctx);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("K4 login page JS posts the password to /ui/login (never in a URL)", async () => {
  const res = await worker.fetch(makeRequest("/ui"), makeEnv(), ctx);
  const html = await res.text();
  assert.ok(html.includes("fetch('/ui/login'"), "login form must POST to /ui/login");
  assert.ok(!html.includes("searchParams.set('key'"), "login form must not put the password in a URL");
});

test("K5 admin UI escapes catalog metadata before rendering HTML", async () => {
  const res = await worker.fetch(makeRequest("/ui", { headers: { Authorization: `Bearer ${ADMIN}` } }), makeEnv(), ctx);
  const html = await res.text();
  assert.ok(html.includes("const id = escapeHtml(f.id);"));
  assert.ok(html.includes("const title = escapeHtml(f.title);"));
  assert.ok(html.includes("const filename = escapeHtml(f.filename);"));
  assert.ok(html.includes("Array.from(document.querySelectorAll('.credit-input'))"));
  const match = html.match(/function escapeHtml\(value\) \{([\s\S]*?)\n    \}/);
  assert.ok(match, "escapeHtml implementation missing");
  const escapeHtml = new Function(`return function escapeHtml(value) {${match[1]}\n}`)();
  assert.equal(escapeHtml(`<img src=x onerror="alert(1)">`), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(escapeHtml("'"), "&#39;");
});

// ---------------------------------------------------------------------------
// L. additional hardening: headers, origin checks, revocation and fast-path limits
// ---------------------------------------------------------------------------
test("L1 admin responses are no-store and nosniff", async () => {
  const env = makeEnv();
  const loginRes = await login(env, ADMIN);
  const pair = cookiePair(loginRes);
  assert.ok(pair);
  const responses = [
    loginRes,
    await worker.fetch(makeRequest("/ui"), env, ctx),
    await worker.fetch(makeRequest("/ui", { headers: { Cookie: pair } }), env, ctx),
    await worker.fetch(makeRequest("/api/credits", { headers: { Cookie: pair } }), env, ctx),
  ];
  for (const res of responses) {
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  }
});

test("L2 cross-origin admin requests fail even with valid credentials", async () => {
  const env = makeEnv();
  const res = await worker.fetch(makeRequest("/api/credits", {
    headers: { Authorization: `Bearer ${ADMIN}`, Origin: "https://evil.example" },
  }), env, ctx);
  assert.equal(res.status, 403);
  assert.equal(res.headers.get("cache-control"), "no-store");

  const sameOrigin = await worker.fetch(makeRequest("/api/credits", {
    headers: { Authorization: `Bearer ${ADMIN}`, Origin: "https://assets.example.test" },
  }), env, ctx);
  assert.equal(sameOrigin.status, 200);

  const loginRes = await worker.fetch(makeRequest("/ui/login", {
    method: "POST",
    headers: Object.assign({ Origin: "https://evil.example" }, JSON_H),
    body: JSON.stringify({ password: ADMIN }),
  }), env, ctx);
  assert.equal(loginRes.status, 403);
  assert.equal(getSetCookie(loginRes), null);
});

test("L3 revoked ADMIN_KEY denies bearer tokens and existing sessions", async () => {
  const env = makeEnv();
  const pair = cookiePair(await login(env, ADMIN));
  env.REVOKED_KEYS = { async get(key) { return key === ADMIN ? "revoked" : null; } };
  const bearer = await worker.fetch(makeRequest("/api/credits", {
    headers: { Authorization: `Bearer ${ADMIN}` },
  }), env, ctx);
  assert.equal(bearer.status, 403);
  const session = await worker.fetch(makeRequest("/api/credits", {
    headers: { Cookie: pair },
  }), env, ctx);
  assert.equal(session.status, 403);
});

test("L4 oversized login body -> 413", async () => {
  const res = await worker.fetch(makeRequest("/ui/login", {
    method: "POST",
    headers: JSON_H,
    body: JSON.stringify({ password: "x".repeat(5000) }),
  }), makeEnv(), ctx);
  assert.equal(res.status, 413);
});

test("H7 fast-path catalog MISS and HIT each call the limiter once", async () => {
  let calls = 0;
  const env = makeEnv({ RATE_LIMITER: { async limit() { calls += 1; return { success: true }; } } });
  env.RESOURCES_KV = makeKV({ "category:fonts": JSON.stringify([{ id: 1 }]) });
  const path = `/category/fonts?limit-test=${++ipCounter}`;
  const first = await fastPath.fetch(makeRequest(path), env, ctx);
  assert.equal(first.status, 200);
  assert.equal(calls, 1);
  await drain();
  const second = await fastPath.fetch(makeRequest(path), env, ctx);
  assert.equal(second.headers.get("x-cache"), "HIT");
  assert.equal(calls, 2);
});

test("H8 fast-path fallback does not double-count the request", async () => {
  let calls = 0;
  const env = makeEnv({ RATE_LIMITER: { async limit() { calls += 1; return { success: true }; } } });
  env.RESOURCES_KV = { async get() { throw new Error("kv down"); } };
  fetchStub = emptyTreeFetch;
  try {
    const res = await fastPath.fetch(makeRequest(`/all?fallback-test=${++ipCounter}`), env, ctx);
    assert.equal(res.status, 200);
    assert.equal(calls, 1);
    await drain();
  } finally {
    fetchStub = null;
  }
});

test("H9 limiter outage keeps public fast-path reads up but closes admin routes", async () => {
  let calls = 0;
  const env = makeEnv({ RATE_LIMITER: { async limit() { calls += 1; throw new Error("limiter down"); } } });
  env.RESOURCES_KV = makeKV({ "category:fonts": "[]" });
  const publicRes = await fastPath.fetch(makeRequest(`/category/fonts?outage-test=${++ipCounter}`), env, ctx);
  assert.equal(publicRes.status, 200);
  assert.equal(calls, 1);
  const adminRes = await fastPath.fetch(makeRequest("/api/credits"), env, ctx);
  assert.equal(adminRes.status, 503);
  assert.equal(adminRes.headers.get("cache-control"), "no-store");
  assert.equal(calls, 2);
});

test("H10 over-limit fast-path request -> 429 after one limiter call", async () => {
  let calls = 0;
  const env = makeEnv({ RATE_LIMITER: { async limit() { calls += 1; return { success: false }; } } });
  const res = await fastPath.fetch(makeRequest(`/all?over-limit-test=${++ipCounter}`), env, ctx);
  assert.equal(res.status, 429);
  assert.equal(calls, 1);
});
