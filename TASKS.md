# TripPlanner follow-up tasks

Audit date: 2026-06-21

This backlog is based on the available TripPlanner conversation history and the current repository state. It includes only requests that are incomplete, unverified, or not safely delivered yet.

## Current verification snapshot

- `npm test`: 99 passed, 1 skipped (`tests/live.integration.test.ts`).
- `npm run lint`: passes with six `@next/next/no-img-element` warnings.
- `npm run build`: passes with the same image warnings and a child-process deprecation warning.
- `.env.local` does not exist, so real Google, Google OAuth, OpenAI, and Gemini workflows are not currently configured locally.
- The newest feature work is still a large uncommitted working tree on `codex/build-mvp-for-ai-trip-planning-system-slvt41`.

## P0 — unblock real use and preserve the work

### T-001 — Commit and publish the current implementation

The Google/LLM, account, collaboration, and later workspace features exist only as uncommitted local changes. This leaves the newest version easy to lose and absent from `dev`/`main`.

- [ ] Review the dirty working tree and remove accidental/generated files.
- [ ] Commit the implementation in coherent changesets.
- [ ] Push the Codex branch.
- [ ] Open a PR against `dev`, run CI, and merge it.
- [ ] Promote the tested release from `dev` to `main` using the agreed branch workflow.
- [ ] Confirm only `main`, `dev`, and genuinely ahead Codex branches remain.

Done when the working tree is clean and the current application is reproducible from the remote repository.

### T-002 — Configure real Google, LLM, and Google sign-in services

The conversations requesting real Google data, LLM planning, and Google login are not operational yet because `.env.local` and external service configuration are missing.

- [ ] Copy `.env.local.example` to `.env.local`; keep it Git-ignored.
- [ ] Enable billing plus Places API (New), Routes API, and Maps JavaScript API.
- [ ] Create separate restricted Google server and browser API keys.
- [ ] Configure either OpenAI or Gemini credentials, billing, and an available model ID.
- [ ] Create a Google OAuth Web client, register `http://localhost:3000/api/auth/google/callback`, and add development test users.
- [ ] Set `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and the redirect URI.
- [ ] Restart the app and verify that Google sign-in and one real trip generation complete without missing-key errors.

Done when a local user can sign in with Google and generate a plan containing real Google place IDs, rich place data, photos, and route geometry.

## P1 — complete the promised acceptance coverage

### T-003 — Run and strengthen the real-provider acceptance test

The opt-in live test has never run in the current checkout and currently checks only day count, place IDs, and the presence of one polyline.

- [ ] Run `RUN_LIVE_INTEGRATION_TESTS=true npm run test:live` with real credentials.
- [ ] Exercise OpenAI and Gemini separately.
- [ ] Verify rich Google fields: coordinates, rating/count, address, hours, website, Maps URL, summaries/reviews, and attributed photos.
- [ ] Verify available route segments have real duration, distance, mode, navigation URL, and overview polyline.
- [ ] Assert that real mode never silently returns mock data.
- [ ] Verify a refinement reroutes only affected days.
- [ ] Keep the test opt-in and document its expected API cost.

Done when the two-day Paris acceptance scenario passes against real services.

### T-004 — Finish map/itinerary synchronization and Maps SDK tests

`tests/mapLayers.test.ts` tests only two pure styling helpers. It does not use a mocked Google Maps SDK or verify card, marker, and polyline interaction.

- [ ] Add a mocked Maps JavaScript SDK integration test.
- [ ] Verify trip, day, and segment layers render the correct routes and markers.
- [ ] Verify there are no artificial overnight connections between days.
- [ ] Verify place-card selection updates the map.
- [ ] Verify marker selection identifies and visibly focuses the matching itinerary card.
- [ ] Verify route-segment selection highlights the leg and mutes the rest of the day.
- [ ] Decide whether Activities and Routing should be shown together or add explicit navigation/focus so cross-page synchronization is obvious.
- [ ] Verify mixed-mode styling and whole-day-link suppression.

Done when synchronization is bidirectional, visible to the user, and covered beyond helper-function tests.

### T-005 — Add the remaining planner failure and repair tests

Several cases explicitly requested in the implementation plan are still untested.

- [ ] Test unresolved and ambiguous place candidates.
- [ ] Test partial Google Place Details responses.
- [ ] Test unavailable routes and mixed available/unavailable days.
- [ ] Test Google/LLM API failures without mock fallback.
- [ ] Test that infeasible schedules trigger at most one LLM repair pass.
- [ ] Test that only affected days are sent to and replaced by the repair pass.
- [ ] Test that failed repairs preserve the initial plan and expose a visible warning.
- [ ] Test photo proxy validation, `no-store` headers, and attribution rendering.

Done when the failure behavior promised by the real-provider plan is deterministic and regression-tested.

### T-006 — Verify the complete multi-user workflow in the browser

Unit tests cover the core data model, but the requested account/collaboration experience has not been verified end to end with multiple real sessions.

- [ ] Register and log in with a local account.
- [ ] Sign in with Google and link Google to an existing local account.
- [ ] Create a shared trip and join it from a second account.
- [ ] Save different budgets, pace, interests, food, accessibility, must-see, exclusion, and notes per member.
- [ ] Exercise owner, editor, voter, and viewer permissions through the UI.
- [ ] Create, vote in, close, and display results for a poll.
- [ ] Rebuild the itinerary and confirm each member's preferences reach the LLM prompt and appear in the result.
- [ ] Add browser-level regression coverage for these workflows.

Done when two users can complete the full collaboration flow without direct API calls.

## P2 — required before hosted multi-user deployment

### T-007 — Replace local JSON persistence with deployment-grade storage

The current `.tripplanner/data.json` store is intentionally limited to local or single-instance use and cannot safely support a hosted multi-instance application.

- [ ] Introduce PostgreSQL with migrations and database constraints.
- [ ] Add transactional handling for memberships, role changes, polls, versions, and concurrent plan edits.
- [ ] Move sessions, OAuth state, and rate limiting to shared durable storage.
- [ ] Encrypt Google OAuth, Calendar, and Gmail refresh tokens at rest.
- [ ] Add backup, restore, retention, and account/trip deletion paths.
- [ ] Either adopt a mature authentication library or complete an independent security review of the custom OAuth/session implementation.
- [ ] Add production deployment and migration documentation.

Done when multiple application instances can safely serve concurrent users.

### T-008 — Clear remaining release-quality warnings

- [ ] Replace raw `<img>` usage with an appropriate optimized image strategy, or document narrowly scoped exceptions where Google attribution/proxy behavior requires it.
- [ ] Remove the `shell: true` child-process deprecation/security warning from `scripts/next-onedrive.mjs`.
- [ ] Re-run tests, lint, and build with no unexpected warnings.

## P3 — new product surfaces

### T-009 — In-car clients (CarPlay & Android Auto) — backend layer first

See [ADR-0003](docs/adr/0003-in-car-clients.md). In-car platforms cannot run the web app;
they need native templates driven by a companion app. The leverage point is a
client-agnostic backend layer that needs no platform entitlement and also unlocks Siri
Shortcuts / Bluetooth briefings on any phone today. Native template surfaces are an
additive phase on the ADR-0002 React Native + Expo app.

- [x] **L0 (this repo, no gate):** bearer-token auth path beside the session cookie —
      `getSessionUser`/`destroySession` accept `Authorization: Bearer`, `requireSameOrigin`
      exempts bearer (CSRF-free by construction), and `POST /api/auth/token` issues a token
      from local credentials (shares login's rate-limit budget). Tested
      (`tests/bearerAuth.test.ts`, `tests/sameOrigin.test.ts`). *(Token model = phone-issued
      session token for now; OAuth device/PKCE still open.)*
- [ ] Add slim, bearer-authed, `withTelemetry`-wrapped `/api/incar/*` read endpoints:
      `trips`, `trips/{id}/today`, `trips/{id}/next`.
- [ ] Add `GET /api/incar/trips/{id}/narration?scope=day|next` returning server-built,
      TTS-ready short text.
- [ ] Add `POST /api/incar/voice` wrapping `consult`/`refine` → concise speakable reply +
      a confirm-first `pendingChange` diff (read & adjust; never silent writes).
- [ ] **L1 (RN+Expo app):** Siri Shortcuts / App Intents entry points + a Bluetooth audio
      briefing that work in any car, phone in pocket.
- [ ] **L2 (gated):** CarPlay **Driving-Task** scene via `react-native-carplay` (list/info/
      POI templates, briefing playback, push-to-talk adjust, nav handed to Maps); request the
      Apple entitlement.
- [ ] **L3 (gated):** Android Auto **POI** scene (AA bridge still beta); pass Google
      pre-launch approval.
- [ ] Voice pipeline: on-device STT/TTS first, motion gating, one-decision-per-turn,
      mandatory spoken confirm before applying a change.
- [ ] **L4 (optional, depends on T-007):** live updates/push and proactive "leave now".

Done when, at minimum, L0 is shipped (in-car backend layer with auth, read, narration, and
confirm-first voice endpoints), with the native phases tracked as a follow-on.

### T-010 — Cross-platform client architecture: shared core + capability ports

See [ADR-0004](docs/adr/0004-cross-platform-client-architecture.md). Target matrix: web (exists),
iOS/Android native (camera, sensors, live navigation, in-car), and future Windows/macOS/Linux
desktop. No single UI framework spans all of these; the shared spine is the backend + a pure-TS
core, with two UI families (React-DOM for web/desktop, RN for mobile/car) meeting at the core.

- [x] **Extract `packages/core`** (framework-agnostic TS) from `src/`: all 24 `src/domain/*`
      modules (zod schemas, constraint engine, money/geo/units, estimates/meals/transport/
      weather/taste). Resolved to source via `tsconfig` `paths` + the Vitest alias
      (`@tripplanner/core`); npm-workspace wiring deliberately deferred (pnpm-vs-Nx open
      question + OneDrive symlink friction). Backend imports it; build + tests green.
- [x] **Typed API client** in core (`packages/core/src/api/`) — `createApiClient` over an
      injectable `Fetcher` (keeps core DOM/Node-free) + bearer token, with `login`, `session`,
      `logout`, `listTrips`, `getTrip`. Tested (`tests/apiClient.test.ts`). Grows endpoint by
      endpoint as features are ported.
- [x] Define **capability ports** in core (`packages/core/src/ports/`) — `LocationPort`,
      `SensorPort`, `CameraPort`, `MediaLibraryPort`, `NavPort`, `NotificationPort`,
      `StoragePort`, `AuthTokenPort`, plus a `Capabilities` bag. Standalone
      `tsconfig` (`lib: es2022`, no DOM/Node) type-checks core in isolation so a forbidden
      react/next/node import fails fast — the boundary guard until an ESLint rule lands.
- [~] Implement ports for the **RN+Expo** app — `AuthTokenPort` done (expo-secure-store,
      `apps/mobile/src/auth/tokenStore.ts`). Still: `Camera`/`Sensor`/`Location`/`MediaLibrary`/
      `Notification` (`expo-camera`/vision-camera, `expo-sensors`, `expo-location` background) —
      ties to ADR-0002 L2 and T-009.
- [ ] **`NavPort` Phase A:** live glanceable guidance (ETA / next turn / "leave now") +
      hand-off deep link to Maps; CarPlay stays Driving-Task, AA stays POI.
- [ ] **`NavPort` Phase B (optional/later):** `MapboxNavProvider` for branded turn-by-turn;
      request Apple Navigation entitlement + AA NAVIGATION category. Swap-in, not a rewrite.
- [ ] **Desktop (lower priority, later):** Tauri 2 shell over the web UI (covers Win/macOS/
      **Linux**); keep the web view layer shell-ready in the meantime. Not `react-native-windows`.
- [ ] Monorepo tooling (pnpm + Turborepo vs Nx) and a lint/boundary rule keeping `core`
      free of React/DOM/RN/Node-only imports.

Done when `packages/core` is the single shared domain, the capability ports exist with at least
the web + RN implementations, and adding a new platform is implementing ports (not a fork).

### T-011 — Mobile app (Expo / React Native): feature parity with the web

The iOS/Android client (`apps/mobile`) consuming `@tripplanner/core` + the shared API client,
talking to the existing backend with a bearer token. Goal: every web feature available on the
phone. Built as runnable vertical slices so it can be verified on-device (Expo Go) as it grows.

- [x] **Foundation + first slice (DONE):** Expo SDK 52 app at `apps/mobile`; Metro resolves
      `@tripplanner/core` to source (no workspace); secure-store `AuthTokenPort`; login → trips
      list → trip detail (days + stops). Backend build + 219 tests green. On-device run is the
      user's step (Expo Go + LAN IP; see `apps/mobile/README.md`).
- [x] **Auth parity:** register + Google sign-in + **profile** all DONE.
      - Profile (`ProfileScreen`): account info (email, Google-linked/password badges) + edit display
        name, home city, bio, and default preferences (budget/pace segmented controls; interests/
        food/accessibility/must-see/exclusions as comma lists). Client `getProfile`/`updateProfile`
        (GET/PATCH `/api/profile`); reached from the Trips header.
      - Register: `/api/auth/token` also registers when a `name` is supplied (shares register/login
        rate limits); client `register`; LoginScreen has a sign-in/create-account toggle.
      - Google (native): `signInWithGoogleIdToken` verifies an ID token via Google tokeninfo
        (aud allowlist = `GOOGLE_OAUTH_CLIENT_ID` + `GOOGLE_OAUTH_NATIVE_CLIENT_IDS`), reusing the
        web link/create logic; `POST /api/auth/google/native` issues a bearer token (tested).
        Mobile `useGoogleSignIn` (expo-auth-session ID-token flow) → `loginWithGoogle`; button
        hidden until `EXPO_PUBLIC_GOOGLE_*` is set. **Needs the user's Google client IDs + on-device
        verification** (Web client works in Expo Go; native client IDs need a dev build).
- [x] **Planning:** consult chat + generate + **refine** all DONE. Consult
      (`apps/mobile/src/screens/ConsultScreen.tsx`): chat fills the request, "Build" generates a
      verified plan, saves it as a trip, opens it. Refine (inline on `TripDetailScreen`): a
      natural-language instruction re-routes only the changed days (`api.refine`) and saves back
      (`api.updateTrip`/PATCH), showing the planner's note. Client gained
      `consult`/`generatePlan`/`createTrip`/`refine`/`updateTrip`.
- [x] **Persist the TripRequest on trips:** `collaborativeTripSchema` + `TripRecord` carry an
      optional `request`; create/update store it; create derives `destination` from it as a
      fallback. Mobile build saves `{ plan, request }` and refine prefers the stored request
      (derives only for older trips); web `TripWorkspaceProvider` does the same on save + load.
      Fully additive (request optional). Tested (`collaboration.test.ts`). Removes the refine
      preference-faithfulness caveat and sets up faithful regeneration.
- [x] **Regenerate (mobile, solo):** "↻ Rebuild" on the trip screen rebuilds the whole itinerary
      from the saved request — confirm dialog → `generatePlan(trip.request)` → `updateTrip` →
      overlay while it runs. Shown only when the trip has a stored `request` (vs refine's edit).
- [x] **GAP CLOSED — group-aware regenerate on mobile:** `TripCollaborationScreen`'s "Rebuild for
      the group" calls `regenerateGroup` → `POST /api/collaboration/trips/{id}/generate`, which
      merges all members' preferences (`getGroupPlanningRequest`) into a new itinerary. The solo
      "↻ Rebuild" on the trip screen remains for personal trips.
- [x] **Collaboration views (members/polls/invite):** `TripCollaborationScreen` (from the trip
      "Group" button) — invite code, members + owner role-change, polls (vote/close/create), and
      the group rebuild. `JoinTripScreen` (from Trips "Join") joins by invite code. Client gained
      `joinTrip`/`changeMemberRole`/`createPoll`/`votePoll`/`closePoll`/`regenerateGroup` + Poll types.
- [x] **Collaboration — per-trip prefs, proposals, versions** (hub links on `TripCollaborationScreen`):
      `MemberPreferencesScreen` edits this member's per-trip preferences (feed the group rebuild);
      `VersionsScreen` lists snapshots (diff highlights) + restore (editor+); `ProposalsScreen` lists
      proposals with diffs/comments, approve/reject (editor+), comment, and **propose a change**
      (refine → createProposal). Client gained `updateMemberPreferences`/`listVersions`/
      `restoreVersion`/`listProposals`/`createProposal`/`commentOnProposal`/`decideProposal` +
      Version/Proposal types (and `TripMember.preferences`). Tested. **Collaboration parity reached.**
- [ ] **Workspace pages:** Overview, Activities, Commodities, Economy, Tasks, Routing, Versions,
      Management — port screen by screen.
- [x] **Gmail auto-fill** (`GmailScreen`, from the trip's "Auto-fill from Gmail" button): connect
      (read-only OAuth opened via expo-web-browser; new `?mode=native` JSON variant of the start
      route), scan booking emails against the plan, review proposals (checkboxes), apply selected →
      new plan (new pure `POST /api/gmail/apply`) → saved via `updateTrip`. Client gained
      `gmailStatus`/`gmailAuthUrl`/`gmailDisconnect`/`scanGmail`/`applyGmail` + types. Tested.
      *(Connect OAuth needs the user's Gmail credentials + on-device verification.)*
- [x] **Calendar sync** (`CalendarScreen`, from the trip's "Sync to Google Calendar" button):
      connect (read-only OAuth via expo-web-browser; new `?mode=native` JSON variant of the start
      route), then sync the plan's stops/meals to **my** calendar or, for owner/editor, **everyone's**
      (`POST /api/calendar/sync` with `scope` user|trip; idempotent). Client gained `calendarStatus`/
      `calendarAuthUrl`/`calendarDisconnect`/`syncCalendar` + types. Tested. *(Connect OAuth needs the
      user's Google Calendar credentials + on-device verification.)*
- [x] **Social feed/follow** (`FeedScreen` from Trips "Feed"): discovery feed (following + popular),
      `PublicTripScreen` (view a public trip read-only, follow the author, **clone** into my trips via
      `createTrip`), `UserProfileScreen` (bio/follow stats + their public trips). Client gained
      `getFeed`/`getPublicProfile`/`getPublicTrip`/`followUser`/`unfollowUser` + Feed/Social types.
      No backend changes — the social routes were already bearer-callable. Tested.
- [x] **Events + busyness:** `EventsScreen` (from Feed) searches events near a place (`getEvents` →
      `/api/events`) with "Plan a trip around this" → seeds `ConsultScreen` (new `seed` on the consult
      route). **Busyness** chips on trip-detail stops, computed on-device from the pure core
      `typicalBusyness` + `inferActivityType` (no backend) — a clean demo of using core domain (not
      just the API) on mobile. Client gained `getEvents` + Event types. Tested.
- [x] **Weather:** day-weather line (condition/temps/precip) + per-stop suitability chips on
      trip-detail (rendered from `day.weather`/`day.weatherSuitability` on the plan), plus actions:
      **Refresh weather** (`refreshWeather` → re-fetch trip) and **Rain-proof this day** on rainy days
      (`rainProofDay` → `updateTrip`). Client gained `refreshWeather`/`rainProofDay` + WeatherRefreshResult.
      Tested.
- [x] **Notifications:** `NotificationsScreen` (from a 🔔 entry on the Trips header with an unread
      badge) lists in-app notifications, tap to open the related trip + mark read, "Mark all read".
      Client gained `getNotifications`/`markNotificationsRead` + Notification type. Tested.
- [ ] **Maps** (`react-native-maps`) + **photos** (camera + media-library ports) — the NATIVE
      capability-port features (ADR-0004). All API-shaped features are now done.
      *(Done: collaboration, gmail, calendar, social, events/busyness, weather, notifications.)*
- [ ] **navigation library** (decide: keep the minimal stack vs adopt expo-router/React
      Navigation) once the screen count grows.
- [ ] Promote `@tripplanner/core` API client coverage as each feature is ported (it currently
      covers auth + trips only).

Done when a user can do on the phone everything they can on the web.

## Requests verified as complete or informational

- Local startup command and Windows Node/npm setup.
- Initial branch cleanup and creation of `main`/`dev`.
- Core OpenAI/Gemini provider abstraction, Google Places/Routes adapters, photo proxy, and deterministic constraint pipeline.
- Core local accounts, profiles, roles, invite codes, per-member preferences, polls, and group-aware generation.
- API pricing/free-usage questions; these require no repository work.
- The unrelated personalized-pet request; it is not part of TripPlanner.
