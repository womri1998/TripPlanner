# TripPlanner

An AI-native itinerary studio that separates creative planning from factual verification:

1. OpenAI or Gemini consults with the traveler and creates a structured, personalized draft.
2. Google Places API (New) resolves every suggestion and supplies ratings, hours, photos, reviews, websites, and Maps links.
3. Google Routes API calculates mixed walking, transit, driving, or bicycling segments with compact overview polylines.
4. A deterministic constraint engine flags overloaded or impractical days.
5. One LLM repair pass can replace unresolved places or simplify infeasible days.

The application never silently substitutes mock data when Google or an LLM provider is selected. Missing keys and provider failures appear as visible errors or itinerary warnings.

## Run locally

```powershell
Copy-Item .env.local.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

For explicit offline development, set both providers to `mock` in `.env.local`:

```env
LLM_PROVIDER=mock
TRAVEL_DATA_PROVIDER=mock
```

## Required services

Create one Google Cloud project with billing enabled and enable:

- Places API (New)
- Routes API
- Maps JavaScript API

Use two separate Google keys:

- `GOOGLE_MAPS_SERVER_API_KEY` for server-side Places, Routes, and photo proxy calls. Restrict it by API and server IP where practical.
- `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_API_KEY` for the interactive map. Restrict it to localhost and production HTTP referrers, and only Maps JavaScript API.

Optionally create a Google Map ID and set `NEXT_PUBLIC_GOOGLE_MAP_ID`.

Choose an AI provider:

```env
LLM_PROVIDER=openai
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-5.5
```

or:

```env
LLM_PROVIDER=gemini
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.5-flash
```

See [.env.local.example](.env.local.example) for the complete configuration.

## User experience

- Hybrid structured form and AI consultation chat.
- Local accounts plus Google sign-in and account linking.
- Reusable traveler profiles with default budget, pace, interests, food, and accessibility preferences.
- Shared trips with owner, editor, voter, and viewer permissions.
- Invite codes, per-trip member preferences, group-aware AI regeneration, and collaborative polls.
- Personalized generation and conversational refinement.
- Rich Google-backed place cards with attributed photos, ratings, hours, summaries, reviews, website links, and Google Maps links.
- Mixed transport per segment, with per-activity colour-coding by type.
- Per-activity meal suggestions placed between specific stops, ranked on a cross of food preferences, a persistent cross-trip taste model, budget, the variety you want, and the expected wait at busy hours.
- Real money throughout: native + home-currency estimates per stop, plus an expense breakdown by topic (food, commodities, transport, attractions, sports) and a per-day spend timeline.
- A pre-trip checklist with full status control, editable prices, nested sub-checklists, and dynamic urgency (reservation windows stay calm until they open, then escalate); sorted by urgency.
- Optional two-way Google Calendar sync that pushes every stop and meal to your — and your tripmates&apos; — calendars after planning and on every edit.
- Three synchronized map layers:
  - **Trip:** compressed color-coded overview for every day.
  - **Day:** one prominent daily route with numbered stops.
  - **Segment:** one selected leg highlighted while the rest is muted.
- A whole-day Google Maps link only appears when every available segment uses the same transport mode. Mixed plans expose accurate per-segment navigation links.
- A multi-page workspace: a **Discover** page (plan from scratch, destination optional) and a per-trip studio with **Overview** (summary + a configurable per-day metric chart), **Activities**, **Commodities**, **Economy**, **Tasks**, **Routing**, **Versions**, and **Management**, plus one-click JSON import/export.
- An **events rail** (Ticketmaster + public holidays) ranked by a blend of general popularity and your profile, with "plan a trip around this".
- A typical **place-busyness** indicator per stop (time-of-day × venue type — an honest estimate, ready for a live foot-traffic provider).
- **Cost estimates** for anything without a confirmed price (place-aware by tier; lodging, flights, car rental, insurance), shown as one total with the estimated portion clearly marked and editable.
- **Social**: trips are public by default — follow travelers, browse a feed and profiles, and clone any public trip into your own draft.
- **Gmail auto-fill** (read-only): scan booking confirmations to fill real prices and reservation/flight/check-in times via deterministic templates with an LLM fallback; you review each change before applying.
- **Versioning**: every change is snapshotted with a one-click restore timeline, plus change proposals that members submit and owners/editors approve or reject.

## API routes

- `POST /api/planner/consult`, `POST /api/trips/{plan,refine,check,day-alternatives}`.
- `GET /api/places/photo?name=places/.../photos/...` (protects the server key, validates resource names, no-store).
- `GET /api/events` for the events rail (provider-neutral; `EVENTS_PROVIDER=ticketmaster|mock`).
- `/api/auth/*` for local registration/login, sessions, passwords, and Google OAuth; `GET/PATCH /api/profile`.
- `/api/collaboration/trips/*` for shared trips, roles, preferences, group generation, polls, plus `/versions` (+ restore) and `/proposals` (+ comments, decide).
- `/api/feed` and `/api/social/*` for the social feed, follow/unfollow, public profiles, and public trips.
- `/api/calendar/google/*` + `/api/calendar/{sync,status}` for two-way Google Calendar sync.
- `/api/gmail/google/*` + `/api/gmail/{status,scan}` for read-only Gmail booking auto-fill (`gmail.readonly`).
- `GET /api/admin/{metrics,errors,events}` for maintainer telemetry (admin-gated).

The photo route protects the server key, validates Google photo resource names, returns no-store responses, and leaves attribution rendering to the place card.

## Accounts and collaboration

Local accounts use scrypt password hashing and opaque HTTP-only sessions. Google sign-in uses the server authorization-code flow with state, PKCE, nonce validation, exact redirect URIs, and verified identity claims. Configure a Web application OAuth client and authorize:

```text
http://localhost:3000/api/auth/google/callback
```

A Google-only account can add a local password later. A local account can link Google from its profile. A verified Google account using the same email links to the existing local identity instead of creating a duplicate.

The local-first store lives at `.tripplanner/data.json`, is excluded from Git, and writes atomically. It is appropriate for local experimentation and a single application instance. The service/API layer deliberately isolates persistence so a hosted deployment can replace it with PostgreSQL without changing planner or UI contracts.

## Observability

A built-in telemetry layer gives the maintainer end-to-end visibility, with no
third-party analytics service required.

- **What's captured** — four append-only event kinds, correlated per request:
  - `api`: every instrumented inbound request (method, route, status, latency,
    country, user/session, and per-request rollups of LLM calls, tokens, cost).
  - `llm`: every OpenAI/Gemini/mock call (provider, model, operation,
    prompt/completion tokens, estimated USD cost, duration, success).
  - `external`: paid third-party calls (Google Places, Google Routes, events).
  - `error`: every logged failure, enriched for humans — a plain-English
    `explanation` and a `hint` (what to check) from a code catalog, the raw
    upstream `details` (the actual text Google/OpenAI/Gemini returned), the
    HTTP status, stack, route, user, and structured `context`. Errors (level
    `error`) and expected `warning`s are counted separately so the error rate
    stays meaningful. The central `apiErrorResponse` and a global
    `onRequestError` hook both feed it.
    - **Auth is debuggable without leaking:** a failed local sign-in still
      returns one generic "Email or password is incorrect." to the user, but the
      log records the real `reason` (`USER_NOT_FOUND`, `WRONG_PASSWORD`, or
      `NO_LOCAL_PASSWORD` for a Google-only account) plus the attempted email.
      Rate-limit hits log the scope, attempt count, and cooldown; Google sign-in
      failures name the exact failed check (e.g. `nonce_mismatch`,
      `audience_mismatch`, `token_expired`) and carry Google's own error text.
- **Where it lives** — newline-delimited JSON under `.tripplanner/telemetry/`
  (one file per UTC day), isolated from the main data store so high-volume writes
  stay O(1). Swap the location with `TRIPPLANNER_TELEMETRY_DIR`. The seam mirrors
  the data store, so a hosted deployment can route events to a database or a
  log/metrics pipeline without touching the call sites.
- **Dashboard** — sign in and open [`/admin`](http://localhost:3000/admin):
  totals (requests, users, tokens, estimated cost, error rate, p50/p95 latency),
  an activity time series, and breakdowns by feature, country, user, model/cost,
  and external system, plus a recent-errors panel with stack traces. A range
  selector (1h–90d) drives everything.
- **Admin API** — `GET /api/admin/{metrics,errors,events}` return the same data
  as JSON (e.g. `?range=30d`, `?kind=llm&userId=...`), for scripts or alerting.
- **Access control** — set `ADMIN_EMAILS` and/or `ADMIN_API_TOKEN` (sent as the
  `x-admin-token` header, not a query param) — see
  [.env.local.example](.env.local.example). With neither set, the dashboard fails
  closed (disabled), never auto-opened.
- **Cost model** — token costs are approximate and configurable via
  `LLM_PRICE_OVERRIDES`; the mock provider records zero-cost synthetic usage so
  the dashboard is fully populated even offline.

To instrument a new route, wrap its handler:

```ts
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("trips.plan", async (req) => { /* ... */ });
```

## Verification

```powershell
npm test
npm run build
```

Normal tests use mocks and make no billable calls. To run the opt-in live acceptance test, configure real keys and set:

```env
RUN_LIVE_INTEGRATION_TESTS=true
```

Then run `npm test`.
