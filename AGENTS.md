# AGENTS.md

## Which checkout to work in

- **Canonical:** the worktree **`/Users/techspot/renderdragon-redesign`** of the main repo
  `/Users/techspot/renderdragon.org`. Do your work here; start feature branches from `origin/main`.
- `/Users/techspot/reddragon/renderdragon.org` is a **separate, stale clone** (120+ commits behind).
  Do not work in it; it caused a lot of "wrong code / wrong port" confusion. It has no `AGENTS.md`
  and its `workers/assets-gateway/` contains only `node_modules` (no `package.json`), so pnpm there
  dies with `ERR_PNPM_NO_PKG_MANIFEST` — an easy false alarm when following deploy instructions.
- `/Users/techspot/renderdragon.org` (main checkout) is a worktree on `main`.
- `origin` = `Coder-soft/renderdragon.org` (fork), `upstream` = `creatorcluster/renderdragon.org`.

## Repository layout / pull requests

This checkout is the `Coder-soft/renderdragon.org` fork. The canonical upstream for this project is
**`creatorcluster/renderdragon.org`** (base branch `main`), which itself forks `Yxmura/renderdragon`.

Open every pull request against upstream **`creatorcluster/renderdragon.org` `main`**, not against the
`Coder-soft` fork. Push the branch to `origin` (the fork) and open a cross-repository PR:

```sh
git push -u origin <branch>
gh pr create --repo creatorcluster/renderdragon.org --base main --head Coder-soft:<branch>
```

GitHub's native linked-branch feature (`gh issue develop`) does not work in the fork, so reference the
relevant fork issue by URL in the PR body instead.

The `redesign/app` line of work is **fully merged into `main`** (PR #107) and there were no open PRs as
of 2026-10-19. Branch from `origin/main`; don't use `redesign/app` as a base or expect pushing to it to
update a PR.

**Merging requires the `creatorcluster` account.** `Coder-soft` can push branches and open PRs but gets
`does not have the correct permissions to execute MergePullRequest`:

```sh
gh auth switch --user creatorcluster
gh pr merge <n> --repo creatorcluster/renderdragon.org --merge
gh auth switch --user Coder-soft   # restore the active account afterwards
```

Two checks are red on fork PRs for environmental reasons — don't chase them:

- `Vercel` → "Authorization required to deploy": the fork PR has to be authorized in Vercel.
- `review` (opencode workflow) → "Could not fetch an OIDC token … add `id-token: write`": the job dies in
  about a second without reviewing anything. CodeRabbit is the review that actually runs.

## Dev environment

- `pnpm dev` runs **Vite on :8080** plus an **Express server on :3000** (`server.js`, which adapts the
  `api/*.js` Vercel handlers and `/api/uploadthing`). Run **one** dev server only.
- **Dev assets bypass the gateway**: `vite.config.ts` proxies `/api/assets-gw/*` straight to the public
  upstreams. Only production goes through `gateway.codersoft.xyz`.
- Commands: `pnpm lint`, `pnpm exec tsc -b`, `pnpm exec vite build`.
  - `tsc` has **pre-existing errors** in `ProfileEditor`/`useCreatorPacks`/`useProfile`/`migrateResources`/
    `AdminResourcesManager`/`chart`/`Analytics` — ignore them; do not "fix" unrelated ones.
  - If deps look stale/wrong (missing module, version mismatch): `pnpm install --frozen-lockfile --config.confirmModulesPurge=false`.
- `/account` = Connected apps; `/partners/dashboard` = partner dashboard; `/oauth/consent` = consent screen.

## Infrastructure map

- **Supabase** project `bmywdrwjdqmrkafhiuwn`. Schema/RLS in `supabase/migrations/*.sql` (all applied).
  Edge Function `partner-keys` (key provisioning). Auth config via Management API.
- **Cloudflare account** "Powernplant101@gmail.com's Account" (id `c6bc31479acbdc8f997bcfa3cacb42b4`).
  Zone **`codersoft.xyz` is in this account; `renderdragon.org` is in a DIFFERENT Cloudflare account** —
  that's why the browser gateway lives on `gateway.codersoft.xyz` instead of a `renderdragon.org` route.
- **Workers** (sources in `workers/`):
  - `codersoft-api-router` → **`api.codersoft.xyz`** (Durable Object `AuthStore`). Verified request auth,
    scopes/rate limits, ordered origin pools with per-origin circuit breaking (`RESOURCES_ORIGINS` /
    `ASSETS_ORIGINS`), `__version`, `__admin/*`.
  - `codersoft-assets-gateway` → **`gateway.codersoft.xyz`** (holds `GATEWAY_SECRET`, minted browser
    sessions, CORS + `SameSite=None` cookies, proxies to the router).
- **e3** (ssh alias `e3`, `home@192.168.100.30`, Debian): systemd service **`hamburger-api`** on
  `127.0.0.1:8788`, source `/home/home/assets-api/server.mjs`, env `/etc/hamburger-api.env`. It builds
  the asset catalog from a local clone `/home/home/assets-renderdragon` (of
  `Renderdragonorg/resources_renderdragon`) and serves the **files from disk** (not GitHub). Exposed via
  the Cloudflare Tunnel as **`hamburger.codersoft.xyz`**.
- **Data flow:** browser → `gateway.codersoft.xyz` (session, signs) → `api.codersoft.xyz` (verifies) →
  e3 `hamburger.codersoft.xyz` (resources catalog + files) / `assets-api-worker` (uploads) → on e3 down,
  fall back to `hamburger-api`/`assets-api-worker`.
- **Uptime Kuma** on e3 (`louislam/uptime-kuma:2` container, host networking, loopback `:3001`, data in
  `/home/home/uptime-kuma/data/kuma.db`, compose file next to it). It does all the monitoring behind
  `/status`. Exposed publicly as **`kuma.codersoft.xyz`** through the same tunnel. Status page slug
  `renderdragon` (id 2) holds the user-facing groups; slug `home` (id 1) holds e3 internals.

## Auth model (why "network manipulation" can't bypass)

- The router requires **HMAC-SHA256 signed requests** (`X-Auth-Client/Timestamp/Nonce/Signature`) for
  every endpoint except `OPTIONS`, `/__router/health`, `/__version`, `/__admin/*`. Canonical string:
  `v1\nMETHOD\nPATH?QUERY\nCLIENT_ID\nTIMESTAMP\nNONCE\nSHA256_HEX(BODY)`. ±300s window; nonce replay
  cache (Durable Object) for writes.
- **Partner keys** carry scopes (e.g. `assets:read`) and rate limits; read-only + path-limited.
- **e3** verifies the router's `X-E3-*` signature with `E3_SHARED_SECRET` (same canonical string, client
  id `api-router`).
- **Supabase OAuth 2.1 server** is enabled (`site_url=https://renderdragon.org`,
  `oauth_server_authorization_path=/oauth/consent`, dynamic registration off). Consent notes below.
- **The browser session transport is cookie *or* bearer, on purpose.** `POST /__session` mints an
  HMAC-signed token, sets it as the `rdgw` cookie **and** returns it in the body; `/__session` and every
  proxied path accept either the cookie or `Authorization: Bearer <token>`. The cookie is *third-party*
  (`renderdragon.org` → `gateway.codersoft.xyz`), so Safari/ITP, Brave, Chrome incognito and strict
  ETP/Firefox drop it — the bearer path is what keeps those visitors (Resources Hub, Font Picker,
  Showcases, Background Generator) working. Keep both when editing `workers/assets-gateway` or
  `src/lib/assetsApi.ts`; never make the cookie the only credential again.

## Secrets (NAMES ONLY — never print, echo, or commit values)

- Router Worker: `ADMIN_KEY`, `E3_SHARED_SECRET`.
- Gateway Worker: `GATEWAY_SECRET`, `TURNSTILE_SECRET`; var `SUPABASE_ANON_KEY` (publishable, not secret).
- Edge Function `partner-keys`: `ROUTER_ADMIN_KEY` (= the router's `ADMIN_KEY`).
- e3: `/etc/hamburger-api.env` → `E3_SHARED_SECRET`, `WEBHOOK_SECRET`.
- GitHub webhook on `Renderdragonorg/resources_renderdragon` → `WEBHOOK_SECRET`.
- Frontend `.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`; production also needs
  `VITE_TURNSTILE_SITE_KEY`.
- Tooling creds: `~/.config/sbase/.env` (`SBASE_ACCESS_TOKEN`), `~/.config/.wrangler/config/default.toml`
  (Cloudflare OAuth token; login with `npx wrangler@4 login --device --browser=false` on e3).
  e3 root password is documented in the global `e3-server` skill.

## Partner program model

- Invite-only. **1 organization = 1 OAuth app** (`partner_apps.org_id` unique).
- Permissions live in **`src/lib/partners/permissions.ts`** (currently `profile`, `email`,
  `favourites:read`) — the single source of truth driving the consent screen, the dashboard, and API
  scopes. Add/remove there and it propagates everywhere.
- `partner_consents` stores the approved profile snapshot; the user-facing **Connected apps** section on
  `/account` reads the `get_my_connected_apps()` RPC and revokes via `partner_consents.revoked_at`.
- The consent page only records a consent when the OAuth client maps to a
  `partner_apps.supabase_client_id` (via the `partner_app_public` RPC). A raw OAuth client that isn't a
  provisioned partner app won't appear in Connected apps.
- Register partner/clients: `POST /auth/v1/admin/oauth/clients` (service role). Delete demo clients when
  done.

## Operational pitfalls (learned the hard way)

- **Cloudflare bot protection** returns `1010` for clients with no/blocked `User-Agent`. Real clients send
  one; python-urllib is blocked.
- **wrangler OAuth token expires**; running any `wrangler` command refreshes it. The token has **no DNS
  scope** — create DNS records with `cloudflared tunnel route dns <tunnel-id> <hostname>` on e3 (uses
  `~/.cloudflared/cert.pem`), not the CF API.
- **sbase / ssh sudo:** never feed the root password and a `bash -s` heredoc down the same stdin (sudo eats
  it). Stage the script to a file and run `echo root | sudo -S -p "" bash /tmp/x.sh`.
- **React StrictMode** double-invokes effects in dev — a one-time request (OAuth authorization) gets
  consumed twice and 400s. Guard with a ref (`startedRef` in `OAuthConsent.tsx`).
- **Supabase OAuth consent endpoints** (`/oauth/authorizations/*`) require the **legacy anon JWT** as the
  `apikey` header (the `sb_publishable_…` key is rejected there). Confidential clients authenticate at
  `/oauth/token` with **`client_secret_basic`**. Consent POST body is `{ "action": "approve"|"deny" }`.
- **e3 powers off nightly 03:00–05:00 PKT** (RTC wake 05:00), so the router falls back to the Cloudflare
  workers. While e3's catalog is empty (e.g. mid-clone) it returns `503` so the router also falls back.
- **Avatars:** third-party hosts get hidden by ad/tracker blockers — served same-origin via `/api/avatar`
  (`api/avatar.js` + the `server.js` route), and the client rewrites URLs with `toDisplayAvatarUrl`.
- **Assets in dev bypass the gateway**; production uses `gateway.codersoft.xyz`.
- **This Mac's tooling:** `jq` is NOT installed (parse with `python3`); `python3` lacks a CA bundle (use an
  unverified `ssl` context, or just `curl`); in zsh never `echo "$JSON"` (interprets escapes) — use
  `printf '%s'`.
- **Design language:** the redesign `index.css` zeroes every radius
  (`[class*="rounded-"]:not(.rounded-full){border-radius:0!important}`) and uses `chamfer`; avoid `rounded-*`
  corners. Colors/type come from the token system (dark, primary purple, Geist/Montserrat).
- **Multi-checkout port confusion** is real — keep a single dev server and kill strays on :8080–:8084.

## Deploy & verify

```sh
# Workers — run from the CANONICAL worktree (see "Which checkout to work in").
# `pnpm install --ignore-workspace` is only needed if node_modules is missing.
cd /Users/techspot/renderdragon-redesign/workers/<api-router|assets-gateway>
pnpm exec wrangler deploy          # add --dry-run to validate the bundle without deploying

# SQL migration
sbase apply-migration --project-id bmywdrwjdqmrkafhiuwn --name <name> --file <path.sql>

# Edge Function
sbase deploy-edge-function --project-id bmywdrwjdqmrkafhiuwn --name partner-keys \
  --file index.ts=supabase/functions/partner-keys/index.ts --entrypoint-path index.ts

# e3 assets service (after editing /home/home/assets-api/server.mjs or credits.json)
ssh e3 'echo root | sudo -S -p "" systemctl restart hamburger-api'

# Health
curl https://api.codersoft.xyz/__router/health
curl https://gateway.codersoft.xyz/__version
curl https://hamburger.codersoft.xyz/__health
curl https://kuma.codersoft.xyz/api/status-page/renderdragon | head -c 200
curl https://renderdragon.org/api/uptime | head -c 200

# Session transport (401 without a session is expected; both must behave the same)
curl -si https://gateway.codersoft.xyz/__session | head -1
curl -si https://gateway.codersoft.xyz/__session -H "Authorization: Bearer <token>" | head -1
curl -si https://gateway.codersoft.xyz/all      -H "Authorization: Bearer <token>" | head -1
```

- **Auto-update:** pushing to `Renderdragonorg/resources_renderdragon` fires three GitHub push
  webhooks: e3 `https://hamburger.codersoft.xyz/__update` (HMAC-verified → `git pull --ff-only` +
  rebuild catalog), `https://assets.codersoft.xyz/api/webhook` and
  `https://hamburger-api.powernplant101-c6b.workers.dev/api/webhook` (both HMAC-verified → rebuild
  `RESOURCES_KV` and bump `cache:version`).
- **Signed-request check:** mint a key via the `partner-keys` Edge Function, then sign
  `v1\nGET\n/all\n<clientId>\n<ts>\n<nonce>\n<sha256(body)>` (HMAC-SHA256 hex) into `X-Auth-*` and call
  `api.codersoft.xyz/all`; check the `x-api-router-upstream` header (`e3` vs `fallback`).
- **Asset pipeline:** catalog = dir tree of `Renderdragonorg/resources_renderdragon`; item fields
  `{id,title,credit,filename,ext,url,size,subcategory}` (plus `preview` for presets). Credits come
  from the credit maps keyed by `category:path` (`credits.json` on e3 / `CREDITS_KV.credits` on the
  workers); neither side derives credits from the filename suffix — the chunk after `__` is only a
  naming convention for humans. File `url`s point at `hamburger.codersoft.xyz/<url-encoded path>`
  on e3 and raw.githubusercontent.com on the original worker. Full details below.

## RenderDragon assets API

### Assets repo (`Renderdragonorg/resources_renderdragon`, branch `main`)

- Category directories: `animations`, `fonts`, `images`, `mcicons`, `mcsounds`, `music`, `presets`,
  `resources`, `sfx` (fixed order; any extra top-level directory matching `[a-z0-9][a-z0-9_-]*` is
  appended alphabetically). `PREVIEWS/` directories and `_list.json` are never listed in the catalog;
  `mcsounds` only lists `.ogg` files.
- Naming: `descriptive name__discord_author.ext` for Discord-sourced files; spaces are normal.
  `DISCORD-ASSETS.md` documents provenance, licensing caveats, excluded files and exact/near
  duplicates. Keep it updated when importing a batch.
- Subcategories: `mcicons`, `presets` and `mcsounds` expose intermediate folder segments as
  `subcategory`; `presets` matches `PREVIEWS/<name>` (with `d`/`a` prefix for davinci/adobe) to set
  `preview`.
- e3 clone lives at `/home/home/assets-renderdragon` (clean `main`, `git pull --ff-only` on update).
- Import workflow: pull/copy new files from `discofetch` downloads (e.g. softpc
  `~/.local/share/fleet/cli/discofetch/downloads/renderdragon`) into the right category with
  `descriptive name__author.ext`, skip exact SHA-256 duplicates, document near-duplicates/caveats in
  `DISCORD-ASSETS.md`, commit and push `main` (never commit secrets or `.env`).

### e3 `hamburger-api` (primary, `/home/home/assets-api/server.mjs`)

- systemd `hamburger-api` on `127.0.0.1:8788`; env `/etc/hamburger-api.env` names only:
  `PORT`, `ASSETS_DIR`, `PUBLIC_BASE`, `E3_SHARED_SECRET`, `WEBHOOK_SECRET` (plus optional
  `CREDITS_FILE`). Exposed through cloudflared tunnel `f138869f-6dc6-4766-9dc7-26bc350479ee`
  (`/etc/cloudflared/config.yml`) as `hamburger.codersoft.xyz → http://localhost:8788`.
- Catalog is built from disk on start and after pull; item ids `(categoryIndex+1)*1000 + index+1`,
  titles title-cased from filename, URLs use `PUBLIC_BASE` + URL-encoded relative path.
- Public routes: `GET /__health` (`{ok,files,categories,updatedAt}`), `POST /__update` (GitHub
  `X-Hub-Signature-256` checked against `WEBHOOK_SECRET`; pulls repo, reloads credits, rebuilds
  catalog; 401 bad signature, 500 pull failure), asset files `GET /<repo path>` (CORS `*`,
  `Cache-Control: public, max-age=86400`, content types map in `server.mjs`).
- Router-only JSON routes require `X-E3-Timestamp`, `X-E3-Nonce`, `X-E3-Signature` verified with
  `E3_SHARED_SECRET` (canonical `v1\nMETHOD\n/req/url?query\napi-router\nts\nnonce\nsha256(body)`,
  ±300s, nonce replay cache; skipped when secret unset): `GET /all`, `/categories`,
  `/category/:name`, `/mcicons`, `/fonts`, `/music_moods`. They return `503 catalog_not_ready`
  while `catalog.total === 0` so the router falls back to the worker.
- Credits: `/home/home/assets-api/credits.json` `{paths:{repoPath:credit}, files:{filename:credit}}`;
  `creditFor()` checks path then filename, otherwise `""`. No filename heuristic on purpose (parity
  with worker catalog).
- Music moods: `music/music_moods.json` read from disk with mtime cache, `GET /music_moods`
  (404 if missing).
- Restart after editing server.mjs/credits.json:
  `ssh e3 'echo root | sudo -S -p "" systemctl restart hamburger-api'`.

### Cloudflare Workers (`assets-api` / `hamburger-api`)

- `workers/resources-api-fast/` is the deployed source for **two** scripts sharing the same
  bundle (`index.js` wrapper + `orig.js` bundle):
  - `assets-api` → `assets.codersoft.xyz` (`wrangler.toml`, rate limiter namespace `1002`)
  - `hamburger-api` → the router's resources fallback
    (`hamburger-api.powernplant101-c6b.workers.dev`, `wrangler.hamburger-api.toml`, namespace `1001`)
  - Both bind `RESOURCES_KV` id `a399531203c442ef975292d7ce365a4a`, `CREDITS_KV` id
    `34f9ccdc9d2c4f308424c7859aa0bb62`, and `RATE_LIMITER`.
- `index.js` intercepts only cacheable `GET /all` and `/category/*` (fast path): assembles `/all`
  from `category:*` KV values by string concatenation, streams `caches.default` hits untouched,
  cache TTL 3600s. `CACHE_VERSION = "v5-kv-versioned"`; cache key is
  `?__rd_cache_v=<CACHE_VERSION>-<cache:version from KV>`, so the webhook bump invalidates
  immediately. Headers `X-Cache`, `X-Cache-Version`, `X-Catalog-Version`; responses say
  `"source":"kv"` / `"kv-cache"`.
- `orig.js` is the downloaded deployed bundle (original source repo unknown) with local patches:
  `CACHE_VERSION = "v4"` + versioned cache key, `updateAllCache` rejects an empty tree, writes all
  categories (including empty arrays), and bumps `RESOURCES_KV.cache:version` to `Date.now()`.
  Do not lose these patches if the bundle is ever re-downloaded.
- `orig.js` routes: `GET /` overview, `/categories`, `/rate-limit`, `/all`, `/category/:name`,
  `/<category>` fallback, `/music_moods|music-moods|moods`, `/docs`, `/docs/openapi.yaml`,
  `/ui` (admin credit manager; auth via `API_KEY`/`ADMIN_KEY` bearer/query/cookie), `/favicon.ico`.
  Admin: `GET/POST/DELETE /api/credits` (credit key `category:path`), `POST /api/cache/purge`
  (runs `updateAllCache`), `POST /api/webhook` (GitHub push, HMAC `WEBHOOK_SECRET`, only
  `refs/heads/main`, runs `updateAllCache`). Per-IP rate limit via `RATE_LIMITER` (60/min, falls
  back to CREDITS_KV counters), audit events written to `CREDITS_KV` under `audit:<iso>:<rand>`.
  The `index.js` fast path serves cacheable GETs before these checks.
- `orig.js` also has `fetchAllCategories` / `fetchFolderContents` GitHub fallback (tree API,
  `GITHUB_TOKEN` optional; raw.githubusercontent.com URLs) used when KV is unavailable, and
  `refreshCache` stale-while-revalidate (stale TTL 86400s).
- Deploy from canonical worktree (`workers/resources-api-fast`, `pnpm exec wrangler versions upload`
  per config then `wrangler versions deploy <id>@100 --yes`; see README for binding count check and
  rollback). Secrets (`ADMIN_KEY`, `API_KEY`, `GITHUB_TOKEN`, `WEBHOOK_SECRET`) are inherited from
  the deployed version; all seven bindings must appear in the upload.
- **Deploy status (2026-12-25):** versioned-cache builds are deployed to both scripts at 100%
  (`assets-api` `77908287-14f3-4167-96dc-367963990cfc`, `hamburger-api`
  `b2d52834-eeb8-44ba-8741-e2d3cbf1ec1c`); rollback versions are `80d5b0da-240b-4398-8e91-020a5e23898d`
  and `2ed11384-c639-4fb1-88a8-fcd63ccfa3a4`. Wrangler OAuth is stored at
  `~/.config/.wrangler/config/default.toml` on e3 (`npx wrangler@4 login --device`).

### Router (`api.codersoft.xyz`, `workers/api-router`)

- Origin pools (`wrangler.toml` vars): `RESOURCES_ORIGINS` =
  `https://hamburger.codersoft.xyz,https://hamburger-api.powernplant101-c6b.workers.dev`;
  `ASSETS_ORIGINS` = `https://assets-api-worker.powernplant101-c6b.workers.dev`; primary timeout
  2500 ms, per-origin failover cooldown 30 s. Resource prefixes: `/categories`, `/category`, `/all`,
  `/fonts`, `/mcicons`, `/music_moods`; everything else goes to assets pool.
- `/__router/health` is public; `/__version` hashes upstreams listed in `VERSION_SOURCES`
  (`/all,/api/assets`), caches the hash in the `AuthStore` Durable Object for
  `VERSION_CACHE_TTL_SECONDS` (300s), and is invalidated on successful writes/uploads.
- All other requests require HMAC signing (`X-Auth-Client/Timestamp/Nonce/Signature`, scopes like
  `assets:read` limited to `GET/HEAD` on `/all`, `/categories`, `/category*`, `/mcicons`, `/fonts`,
  `/music_moods`). Response header `x-api-router-upstream` shows `e3` or `fallback`.

### Verification after importing assets

```sh
# e3 catalog count should increase and /__update should have pulled
curl -s https://hamburger.codersoft.xyz/__health
curl -sI https://hamburger.codersoft.xyz/images/<new-file>.png | head -1
# Cloudflare KV-backed catalog: bypass 1 h cache with a unique query, or wait for deploy of versioned key
curl -s "https://assets.codersoft.xyz/all?nocache=$(date +%s)" | head -c 300
curl -s "https://hamburger-api.powernplant101-c6b.workers.dev/all?nocache=$(date +%s)" | head -c 300
# router version should change once e3 and workers reflect the push
curl -s https://api.codersoft.xyz/__version
# webhook delivery status (needs repo admin)
gh api repos/Renderdragonorg/resources_renderdragon/hooks --jq '.[] | {id, config: .config.url}'
```

## Still-open / config-only (as of last touch)

- The status page reads Uptime Kuma through `api/uptime.js` (defaults to `https://kuma.codersoft.xyz`,
  slug `renderdragon`; override with `UPTIME_KUMA_URL` / `UPTIME_KUMA_PAGE`). Kuma's status-page API sends
  **no CORS headers**, so the browser must go through that proxy rather than calling Kuma directly.
- Monitor blurbs on `/status` are keyed by monitor name in `src/lib/status.ts`, because Kuma's public API
  exposes names and types but not descriptions. A new monitor appears automatically and simply has no
  blurb until the map is updated.
- Kuma has no REST CRUD (its router only serves badges), so monitors are created in the Kuma UI or in
  `kuma.db`. Hand-editing needs the container stopped and the box has no `sqlite3` CLI; use `python3`, or
  copy `kuma.db*` to the Mac and query it there.
- `looney.codersoft.xyz` answers Cloudflare error 1033, so the Looney check API monitor is red.
- `VITE_TURNSTILE_SITE_KEY` must be set in the deploy env for anonymous asset sessions (logged-in users
  bypass Turnstile via their Supabase token).
- OIDC asymmetric signing keys are not yet enabled in Supabase. `standardScopesFor` requests
  `openid` (per `oauth-consent.md`), which needs RS256/ES256 signing keys enabled before ID tokens work.
- Demo OAuth clients should be deleted.
- Production deploys from **`creatorcluster/renderdragon.org` `main`** (Vercel Production deployments
  follow main SHAs, e.g. `07e76a9` on 2026-10-19), so merging a PR to `main` is enough for the site.
  Worker deploys are **manual** (`wrangler deploy` from the canonical worktree) — merging never ships
  Worker code.
