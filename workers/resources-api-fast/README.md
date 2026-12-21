# resources-api-fast

Speed layer for the `assets-api` Worker, which serves **`assets.codersoft.xyz`** (the
"Resources RenderDragon API" that backs the resources catalog in dev and for partners).

## Why it exists

The original handler built `/all` by fetching the whole git tree from the GitHub API and
assembling a 3.6 MB pretty-printed payload, and it re-parsed and re-serialised that payload
on every cache hit. On the Workers **Free** plan (10 ms CPU per request, zone
`codersoft.xyz` is `Free Website`) that tripped Cloudflare error **1102**
("Worker exceeded resource limits") most of the time:

```
wrangler tail assets-api
outcome: exceededCpu  ->  Error: Worker exceeded CPU time limit.
cpu: 10, 18, 20, 20, 20, 20, 21, 39, 106 ms   (6 of 9 killed)
```

Uptime Kuma measured ~49% uptime over 24 h (84 of the last 100 checks down).

## What it does

`index.js` wraps the original bundle (`orig.js`) and intercepts only the two cacheable
routes, `/all` and `/category/*`:

- `/all` is assembled from the per-category `RESOURCES_KV` values by string
  concatenation. No `JSON.parse`, no `JSON.stringify`, no GitHub API call.
- A cache hit streams the stored body back untouched, so the payload never enters JS.
- A KV miss or any error falls through to the original handler for the remaining routes.
- Fast-path and fallback requests share one rate-limit decision, so the KV optimization
  does not bypass throttling or count a fallback twice.

Measured after deploy, same route, same clients:

| path | before | after |
| --- | --- | --- |
| `/all` cache hit | 20-106 ms CPU, ~2/3 killed | **0-1 ms CPU**, 200 |
| `/all` cold build | ~100 ms + GitHub API | **~20 ms** from KV |
| payload size | 3.63 MB (indented) | 2.71 MB (compact) |

## Applied to both scripts

The same bundle is deployed twice, and both were patched:

| script | serves | config | deployed version | rollback version |
| --- | --- | --- | --- | --- |
| `assets-api` | `assets.codersoft.xyz` | `wrangler.toml` (rate limiter `1002`) | `80d5b0da-240b-4398-8e91-020a5e23898d` | `be6bab9d-7cbc-4423-8f47-9b5c0dbe2a45` |
| `hamburger-api` | the router's resources pool (`RESOURCES_ORIGINS`) | `wrangler.hamburger-api.toml` (rate limiter `1001`) | `2ed11384-c639-4fb1-88a8-fcd63ccfa3a4` | `56afd97c-0b31-4acd-8e51-2f9126b41b0d` |

## Security model (hardened after the legacy audit)

- **Admin routes fail closed.** `/ui`, `/ui/login`, `/api/credits` (GET/POST/DELETE),
  `/api/cache/purge` and `/api/webhook` all require authentication. If `ADMIN_KEY` is
  not configured they return **503** - they never authorize anonymously.
- **Browser admin auth is a session cookie.** `POST /ui/login` with JSON
  `{"password": "<ADMIN_KEY>"}` mints an opaque, HMAC-signed, expiring token
  (`v1.<exp>.<nonce>.<sig>`) and sets it as `docs_session` with
  `HttpOnly; Secure; SameSite=Strict; Max-Age=3600`. The signing key is derived from
  `ADMIN_KEY` (HMAC label `resources-api-fast/session-v1`), so rotating `ADMIN_KEY`
  invalidates all sessions. The login form sends the password in the POST body only.
  Admin requests must be same-origin when an `Origin` header is present, and admin
  responses carry `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- **No keys in HTML, JS, URLs, cookies or logs.** Neither `ADMIN_KEY` nor `API_KEY`
  is ever embedded in the served UI, put in query strings, stored in the session
  cookie, or written to audit/console logs. Query-string auth (`?key=`) is no longer
  accepted anywhere.
- **Server-to-server admin auth** uses `Authorization: Bearer <ADMIN_KEY>` only. Raw
  authorization values, query strings and `API_KEY` are rejected (the `API_KEY` binding
  stays declared for compatibility but is unused by the code).
- **Admin UI output is escaped.** Catalog IDs, titles, filenames and credits are
  HTML-escaped before they are rendered with `innerHTML`.
- **Rate limiting fails closed on protected routes.** If the `RATE_LIMITER` binding
  errors or is missing and the `CREDITS_KV` fallback is unavailable, protected routes
  return **503** instead of allowing traffic. Public catalog reads (`/all`,
  `/category/*`, `/`, `/docs`, ...) stay available during a limiter outage. The limiter
  covers both the `index.js` fast path and the `orig.js` fallback exactly once per request.

## Deploy

```sh
cd workers/resources-api-fast
pnpm exec wrangler versions upload -c wrangler.toml                 # assets-api
pnpm exec wrangler versions upload -c wrangler.hamburger-api.toml   # hamburger-api
pnpm exec wrangler versions deploy <version-id>@100 --yes --message "..."
```

A version upload only includes the bindings the config declares, so both files declare all
of them. Verify the version has seven bindings (`ADMIN_KEY`, `API_KEY`, `CREDITS_KV`,
`GITHUB_TOKEN`, `RATE_LIMITER`, `RESOURCES_KV`, `WEBHOOK_SECRET`) before deploying; secrets
are inherited from the deployed version, but a missing KV or rate-limit binding is dropped
silently and breaks credits and rate limiting.

Note: `API_KEY` stays declared so version uploads keep the binding, but since the
security hardening it no longer authorizes any route (see "Security model").

Rollback: `wrangler versions deploy <rollback version>@100 --yes`.

### Verify the auth hardening

```sh
# Browser admin login: the password goes in the POST body, never in a URL.
curl -si -X POST https://assets.codersoft.xyz/ui/login \
  -H 'Content-Type: application/json' \
  -d '{"password":"<ADMIN_KEY>"}' | grep -i '^set-cookie:'
# Expect: docs_session=<opaque token>; Path=/; HttpOnly; Secure; SameSite=Strict

# The session cookie authorizes the UI and the credits API:
curl -s -o /dev/null -w '%{http_code}\n' https://assets.codersoft.xyz/ui \
  -H 'Cookie: docs_session=<token from above>'        # 200
curl -s -o /dev/null -w '%{http_code}\n' https://assets.codersoft.xyz/api/credits \
  -H 'Cookie: docs_session=<token from above>'        # 200

# Server-to-server: Authorization header only.
curl -s -o /dev/null -w '%{http_code}\n' https://assets.codersoft.xyz/api/credits \
  -H 'Authorization: Bearer <ADMIN_KEY>'              # 200

# These must all fail:
curl -s -o /dev/null -w '%{http_code}\n' https://assets.codersoft.xyz/api/credits \
  -H 'Authorization: Bearer <API_KEY>'                # 401 (API_KEY is not admin)
curl -s -o /dev/null -w '%{http_code}\n' 'https://assets.codersoft.xyz/api/credits?key=<ADMIN_KEY>'  # 401 (no query keys)
curl -s -o /dev/null -w '%{http_code}\n' https://assets.codersoft.xyz/api/credits                   # 401

# Regression tests (node:test, no extra dependencies), from the repo root:
node --test workers/resources-api-fast/orig.security.test.js
```

## Caveats

- `orig.js` is the deployed bundle as downloaded from Cloudflare
  (`GET /accounts/<acc>/workers/scripts/assets-api/content/v2`), not the original source.
  **The worker's source repository is not known.** If someone deploys `assets-api` from
  its real source, this wrapper is replaced and `/all` regresses; the same two changes need
  to be made there instead.
- `/all` now reports `"source": "kv"` (was `"github-api-optimized"`) and is compact JSON.
  Fields, category names and counts are unchanged.
- Data comes from `RESOURCES_KV`, which the catalog rebuild updates. The cache TTL is 1 h.
