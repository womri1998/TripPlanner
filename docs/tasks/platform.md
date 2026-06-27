# Platform: cross-platform core, mobile, in-car & release

How TripPlanner runs on more than the web: the shared core + capability ports, the mobile app,
in-car/navigation surfaces, and app-store release. These share one spine (a pure-TS `packages/core`
+ ports), so they live together. ADRs: [0002](../adr/0002-photo-ingestion-clients.md),
[0003](../adr/0003-in-car-clients.md), [0004](../adr/0004-cross-platform-client-architecture.md).

## T-010 — Cross-platform client architecture: shared core + capability ports

**P3 · effort: L · owner: agent · status: in-progress**

**Shipped:** `packages/core` extracted (all 24 `src/domain/*` modules as `@tripplanner/core`,
resolved via tsconfig paths + Vitest alias; npm-workspace deferred for OneDrive/pnpm reasons); a
typed API client (`createApiClient` over an injectable `Fetcher`, keeps core DOM/Node-free); the 8
capability ports (`Location/Sensor/Camera/MediaLibrary/Nav/Notification/Storage/AuthToken` + a
`Capabilities` bag) with a standalone tsconfig boundary guard. RN `AuthTokenPort` done
(expo-secure-store).

Open:

- [ ] Implement remaining RN ports: `Camera`/`Sensor`/`Location`/`MediaLibrary`/`Notification`
      (expo-camera/vision-camera, expo-sensors, expo-location background) — ties to T-009 / T-020.
- [ ] **`NavPort` Phase A:** live glanceable guidance (ETA / next turn / "leave now") + hand-off
      deep link to Maps; CarPlay stays Driving-Task, AA stays POI.
- [ ] **`NavPort` Phase B (later):** `MapboxNavProvider` for branded turn-by-turn; request Apple
      Navigation entitlement + AA NAVIGATION category. Swap-in, not a rewrite.
- [ ] **Desktop (later):** Tauri 2 shell over the web UI (Win/macOS/**Linux**); keep the web view
      shell-ready meanwhile. Not `react-native-windows`.
- [ ] Monorepo tooling (pnpm + Turborepo vs Nx) + a lint/boundary rule keeping `core` free of
      React/DOM/RN/Node-only imports.

Done when `packages/core` is the single shared domain, ports exist with web + RN implementations,
and adding a platform = implementing ports (not a fork).

## T-011 — Mobile app (Expo / React Native): feature parity with the web

**P3 · effort: L · owner: mixed · status: in-progress** (on-device runs/builds = FOUNDER-TODO H-13)

`apps/mobile` (Expo SDK 52) consuming `@tripplanner/core` + the shared API client over a bearer
token. **All API-shaped features are done.**

**Shipped:** foundation (login → trips → detail); auth parity (register + native Google sign-in +
profile); planning (consult + generate + refine + solo regenerate); the `TripRequest` persisted on
trips; full collaboration parity (members/polls/invite, group rebuild, per-trip prefs, versions,
proposals); Gmail auto-fill; Calendar sync; social feed/follow; events + on-device busyness;
weather chips + refresh + rain-proof; in-app notifications.

Open:

- [ ] **Workspace pages:** Overview, Activities, Commodities, Economy, Tasks, Routing, Versions,
      Management — port screen by screen.
- [ ] **Maps** (`react-native-maps`) + **photos** (camera + media-library ports) — the NATIVE
      capability-port features (ADR-0004); need a custom dev build + on-device testing, not just
      Metro. Ties to T-010 ports and T-020.
- [ ] **Navigation library** decision: keep the minimal state-based stack vs adopt expo-router /
      React Navigation once the screen count grows.
- [ ] Promote `@tripplanner/core` API-client coverage as each feature is ported (currently auth +
      trips + the ported endpoints).

Done when a user can do on the phone everything they can on the web.

## T-009 — In-car clients (CarPlay & Android Auto) — backend layer first

**P3 · effort: XL · owner: mixed · status: in-progress** (L0 done; L2/L3 need Apple/Google
entitlements = founder)

In-car platforms can't run the web app → native template surfaces driven by a companion app,
additive to the RN app. CarPlay = **Driving-Task** category, AA = POI (NOT Navigation — hand
turn-by-turn to Maps). See [ADR-0003](../adr/0003-in-car-clients.md).

**Shipped — L0 (no gate):** bearer-token auth beside the session cookie (`getSessionUser`/
`destroySession` accept `Authorization: Bearer`; `requireSameOrigin` exempts bearer = CSRF-free);
`POST /api/auth/token` issues a token from local credentials. *(Token = phone-issued session token;
OAuth device/PKCE still open — see [security.md](security.md) T-028.)*

Open:

- [ ] Slim, bearer-authed, `withTelemetry`-wrapped `/api/incar/*` read endpoints: `trips`,
      `trips/{id}/today`, `trips/{id}/next`.
- [ ] `GET /api/incar/trips/{id}/narration?scope=day|next` returning server-built, TTS-ready text.
- [ ] `POST /api/incar/voice` wrapping `consult`/`refine` → concise speakable reply + a confirm-first
      `pendingChange` diff (read & adjust; never silent writes).
- [ ] **L1 (RN app):** Siri Shortcuts / App Intents + a Bluetooth audio briefing (any car, phone in
      pocket).
- [ ] **L2 (gated):** CarPlay Driving-Task scene via `react-native-carplay`; request the Apple
      entitlement.
- [ ] **L3 (gated):** Android Auto POI scene (AA bridge still beta); pass Google pre-launch approval.
- [ ] Voice pipeline: on-device STT/TTS first, motion gating, one-decision-per-turn, mandatory
      spoken confirm before applying.
- [ ] **L4 (optional, depends on T-007):** live updates/push + proactive "leave now".

Done when, at minimum, L0+ the in-car backend layer (auth, read, narration, confirm-first voice) is
shipped, with native phases tracked as a follow-on.

## T-029 — Mobile app-store release readiness

**P2 · effort: M · owner: human · status: todo** (accounts/submission = FOUNDER-TODO H-11…H-14)

`apps/mobile` runs in Expo Go today; nothing tracks store submission.

- [ ] EAS production builds (iOS + Android), an Apple Developer account, a Google Play Console account.
- [ ] Move native-capability features (maps, camera, media library — T-011/T-020) to custom dev/prod
      builds; they don't run in Expo Go.
- [ ] App Store privacy "nutrition labels" + Play "Data safety" forms (depends on the T-026 data
      inventory, [compliance.md](compliance.md)).
- [ ] Age/content ratings consistent with [safety-content.md](safety-content.md) T-025 and OQ-4.
- [ ] Store listings + screenshots (coordinate ASO with [growth.md](growth.md) T-033); in-app
      account deletion (Apple requirement — ties to T-026).
- [ ] OTA-update vs binary-release strategy (Expo Updates).

Done when signed iOS/Android builds pass store review and are installable by external users.
