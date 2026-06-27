# Foundations

Preserve the work and get a real environment running. **Start here** — nothing else is verifiable
until these land. The human-only parts (creating keys/accounts) are in
[../../FOUNDER-TODO.md](../../FOUNDER-TODO.md) H-1…H-5.

## T-001 — Commit and publish the current implementation

**P0 · effort: S · owner: mixed · status: in-progress**

The Google/LLM, account, collaboration, and workspace features plus the new mobile work exist
partly as uncommitted local changes. This leaves the newest version easy to lose.

- [ ] Review the dirty working tree and remove accidental/generated files.
- [ ] Commit the implementation in coherent changesets.
- [ ] Push the branch.
- [ ] Open a PR against `dev`, run CI, and merge it.
- [ ] Promote the tested release from `dev` to `main` using the agreed branch workflow.
- [ ] Confirm only `main`, `dev`, and genuinely-ahead branches remain.

Done when the working tree is clean and the current app is reproducible from the remote repo.

## T-002 — Configure real Google, LLM, and Google sign-in services

**P0 · effort: S · owner: human · status: todo**

Real Google data, LLM planning, and Google login are not operational because `.env.local` and
external service configuration are missing. See the **Manual setup** reference below and
FOUNDER-TODO H-1…H-5.

- [ ] Copy `.env.local.example` to `.env.local`; keep it Git-ignored.
- [ ] Enable billing plus Places API (New), Routes API, and Maps JavaScript API.
- [ ] Create separate restricted Google server and browser API keys.
- [ ] Configure OpenAI or Gemini credentials, billing, and an available model ID.
- [ ] Create a Google OAuth Web client, register the localhost callback, add dev test users.
- [ ] Set the OAuth client ID/secret and redirect URI.
- [ ] Restart and verify Google sign-in and one real trip generation complete without key errors.

Done when a local user can sign in with Google and generate a plan with real place IDs, rich place
data, photos, and route geometry.

---

# Manual setup & API keys (operator reference)

Consolidated list of every credential/env var the app reads. Canonical commented sources:
[`.env.local.example`](../../.env.local.example) (backend) and
[`apps/mobile/.env.example`](../../apps/mobile/.env.example) (mobile). Split into **local QA** and
the stricter **production cloud** set. Related: T-007 (durable store, [infrastructure.md](infrastructure.md)),
T-024 (cost/quota, [monetization.md](monetization.md)), T-027 (Google production verification,
[compliance.md](compliance.md)).

## Local QA (`.env.local` at repo root)

Copy `.env.local.example` → `.env.local` (Git-ignored). Anything unset falls back to a mock/keyless
provider where one exists, so you can QA incrementally.

- [ ] **Google Maps Platform:** `GOOGLE_MAPS_SERVER_API_KEY` (Places New + Routes; server key,
      IP-restricted) and `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_API_KEY` (Maps JS; referrer-restricted to
      localhost); optional `NEXT_PUBLIC_GOOGLE_MAP_ID`. Needs billing. Without the browser key the
      map shows "configuration required."
- [ ] **LLM:** `LLM_PROVIDER=openai|gemini`, then `OPENAI_API_KEY`+`OPENAI_MODEL` or
      `GEMINI_API_KEY`+`GEMINI_MODEL`. `mock` needs no key.
- [ ] **OAuth base:** `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`,
      `GOOGLE_OAUTH_REDIRECT_URI`. Add dev test users on the consent screen.
- [ ] **Gmail:** `GMAIL_REDIRECT_URI` (reuses the OAuth client; `gmail.readonly` is **restricted** —
      fine in testing mode for your own account).
- [ ] **Calendar:** `GOOGLE_CALENDAR_REDIRECT_URI` + `CALENDAR_TIME_ZONE` (IANA).
- [ ] **Events:** `EVENTS_PROVIDER=ticketmaster` + `TICKETMASTER_API_KEY` (free) — or `mock`.
- [ ] **Weather:** keyless (`WEATHER_PROVIDER=open-meteo` default).
- [ ] **Mobile native sign-in:** backend `GOOGLE_OAUTH_NATIVE_CLIENT_IDS` lists the mobile client
      IDs; `apps/mobile/.env` sets `EXPO_PUBLIC_API_BASE_URL` (PC LAN IP, not localhost) +
      `EXPO_PUBLIC_GOOGLE_WEB/IOS/ANDROID_CLIENT_ID`.
- [ ] **Optional:** `TRIPPLANNER_ENCRYPTION_KEY` (omittable in dev), `BESTTIME_API_KEY` (real
      busyness), `ADMIN_EMAILS`/`ADMIN_API_TOKEN` (open `/admin`).
- [ ] **Billable live tests:** `RUN_LIVE_INTEGRATION_TESTS=true` (see [testing.md](testing.md) T-003).

## Production cloud (additional / stricter)

- [ ] **Separate prod credentials:** Google server + browser keys restricted to the prod domain; a
      separate OAuth client with prod redirect URIs (`/api/auth/google/callback`,
      `/api/gmail/google/callback`, `/api/calendar/google/callback`); separate LLM keys/billing.
- [ ] **`TRIPPLANNER_ENCRYPTION_KEY` REQUIRED** under `NODE_ENV=production` before connecting
      Gmail/Calendar — the app refuses to write plaintext tokens. Stable 32+ byte secret in a
      secrets manager; rotating/losing it makes stored tokens undecryptable.
- [ ] **`TRUSTED_PROXY_HOPS`** matched to the proxy/CDN chain.
- [ ] **`CSP_ENFORCE=true`** after browser-verifying the map (build-time; rebuild to apply — see
      [security.md](security.md) T-028).
- [ ] **`ADMIN_EMAILS`/`ADMIN_API_TOKEN`** set (dashboard fails closed); header only, never query.
- [ ] **Durable storage (T-007):** local JSON, telemetry NDJSON, the in-process rate-limit `Map`,
      and `PHOTO_STORAGE_PROVIDER=local` are per-instance → Postgres + shared store + R2/B2.
- [ ] **Restricted-scope verification (T-027):** Gmail/Calendar need Google app verification + CASA
      + a hosted privacy policy before non-test users can connect.
- [ ] **Cost controls (T-024):** per-user quotas/budget caps on LLM/Google/events spend.
