# ADR-0003 — In-car clients (CarPlay & Android Auto)

- **Status:** Proposed
- **Date:** 2026-06-25 (amended 2026-06-25 — see *Amendment* below)
- **Deciders:** @womri1998
- **Related:** [ADR-0002](0002-photo-ingestion-clients.md) (chose **React Native + Expo** as the native client); [ADR-0004](0004-cross-platform-client-architecture.md) (shared core, capability ports, live-nav upgrade path); `TASKS.md` T-007 (deployment-grade storage), T-009 (in-car backend layer)

## Context

We want the platform usable in **CarPlay and similar ecosystems** (Android Auto) so a
traveller — usually the driver or front passenger — can, hands-light and eyes-up:

1. **View upcoming routes** for the active trip (next stop, today's stops, the leg to drive next).
2. **Hear summaries** — the day ahead, or just "what's my next activity".
3. **Have a conversation with the agent** to understand and **adjust** the plan by voice
   (scoped this round to **voice-only, read & adjust** — the driver can ask, hear, and make
   spoken changes that update the real plan, with confirmation).

The existing product is a Next.js web app with a rich itinerary model and an LLM agent
([`tripOrchestrator`](../../src/orchestrator/tripOrchestrator.ts)) that already does
conversation (`consult`) and instruction-driven editing (`refine`). The question this ADR
decides is **how an in-car surface consumes that**, given that in-car platforms do not run
web apps.

### Grounding facts (researched 2026-06-25)

- **CarPlay and Android Auto cannot render a web app or arbitrary native UI.** Both expose a
  fixed, template-based framework, driven by a native iOS/Android app — Apple's `CPTemplate`
  family and Google's *Android for Cars App Library*. There is no WebView surface for driving.
  Driver-distraction rules cap rows, forbid free-scrolling/long text, and forbid video.
- **CarPlay is entitlement-gated to one category.** Apple grants a CarPlay entitlement only
  after review, the app must fit **one** supported category and cannot span categories.
  Categories: **Audio, Communication (SiriKit), Driving Task, EV charging, Fueling,
  Navigation (turn-by-turn), Parking, Quick Food Ordering.** The entitlement you receive
  (e.g. `carplay-driving-task`, `carplay-maps`, `carplay-audio`) determines which template
  set you may use. The **Navigation** template (`CPMapTemplate`, custom map) is granted only
  to apps that actually provide turn-by-turn guidance.
- **A trip planner is not a clean fit for any single category** — but **Driving Task** fits
  best. Driving-Task apps use a constrained, non-map template set (`CPListTemplate`,
  `CPInformationTemplate`, `CPPointOfInterestTemplate`, `CPGridTemplate`) for quick tasks a
  driver does *in addition to* navigating. "Next stop / today's plan / pick a stop / hear a
  briefing / nudge the plan" is exactly that. We **do not** rebuild turn-by-turn; we hand off
  navigation to Apple/Google Maps via the `googleMapsUri` / per-segment `googleMapsUrl` the
  itinerary already carries ([schemas.ts](../../src/domain/schemas.ts)).
- **Android Auto** uses the same template philosophy. Supported categories include
  **NAVIGATION, POI, MEDIA, MESSAGING, WEATHER, IOT** (`PARKING`/`CHARGING` folded into
  **POI** since Car App Library 1.3). The **POI** category — `ListTemplate`, `PaneTemplate`,
  `GridTemplate`, `PlaceListMapTemplate`, `MessageTemplate` — fits "show upcoming stops, view
  one, hand off to nav" without being a full navigation provider. Production listing requires
  **Google pre-launch approval**; the bar is high and category-strict.
- **`react-native-carplay` bridges both** (CarPlay since v1; **Android Auto added in 2.4.0,
  still beta**). Expo support exists via community config plugins (KMalkowski's, old
  architecture, RN-CarPlay 2.3.0; the `@g4rb4g3` fork tracks Expo SDK 53 / RN 0.76+ / new
  architecture). It runs in a **custom dev client / EAS build, not Expo Go**, and splits the
  app into two scenes (phone scene + car scene). This means the car surfaces can live **inside
  the same RN+Expo app ADR-0002 already chose** — no second codebase — at the cost of riding
  community bridges on a still-maturing new-architecture path.
- **The Android voice landscape changed under us.** Google Assistant was retired (server
  shutdown **31 Mar 2026**) in favour of **Gemini**. So the legacy "Assistant **App Actions**"
  voice path is **gone**; Android voice now means an **in-app push-to-talk pipeline** (our own
  STT→agent→TTS), optionally surfaced to Gemini later. On iOS, **App Intents + Siri** still
  provide discrete voice entry points ("Hey Siri, what's my plan today"), and iOS 18+ supports
  conversational follow-ups — but **free-form** agent conversation is still our own in-app
  pipeline, not something SiriKit does generically for third parties.
- **Auth is cookie + same-origin today.** Sessions are httpOnly `SameSite=Lax` cookies with a
  `requireSameOrigin` CSRF guard on the expensive endpoints
  ([session.ts](../../src/auth/session.ts), [consult route](../../app/api/planner/consult/route.ts)).
  A native/in-car client cannot use cookies or pass a same-origin check, so it needs a
  **bearer-token** path. Internally, sessions are already opaque hashed tokens, so adding an
  `Authorization: Bearer` path beside the cookie is small.

## Decision

Treat "in-car" as **two independent deliverables**, gated very differently. Ship the
backend value first (no platform gate), then the native template surfaces (platform-gated).

### D1 — Three-layer architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  Car surface  — native templates (CarPlay Driving-Task / AA POI) │  Phase 1
│      built with react-native-carplay, inside the ADR-0002 app    │  (gated)
├─────────────────────────────────────────────────────────────────┤
│  Companion app  — RN + Expo (ADR-0002): phone UI, auth, voice    │  Phase 1
│      pipeline (push-to-talk → STT → backend → TTS), nav hand-off │
├─────────────────────────────────────────────────────────────────┤
│  In-car backend layer  — THIS repo (Next.js)                     │  Phase 0
│   • bearer-token auth for native clients                         │  (no gate)
│   • read API: upcoming / today / next-activity (slim payloads)   │
│   • narration API: server-built, TTS-ready short text            │
│   • voice-conversation API: wraps consult/refine → speakable     │
│     reply + structured "what changed" diff                       │
└─────────────────────────────────────────────────────────────────┘
```

The backend layer is the leverage point: it is **client-agnostic** (same pattern as ADR-0001/0002),
needs **no entitlement**, and independently unlocks **Siri Shortcuts / App Intents** and a
**Bluetooth audio briefing** that work in *any* car *today*.

### D2 — Staged automation ladder

| Level | What | Where | Platform gate | Status |
|---|---|---|---|---|
| **L0** | In-car **backend layer**: bearer auth, read endpoints, server narration, voice-conversation endpoint | This repo | **None** | **Now** (T-009) |
| **L1** | **Siri Shortcuts / App Intents** + **Bluetooth audio briefing** — "what's my plan today / next stop" works in any car, phone in pocket | RN+Expo app (App Intents) + L0 | None | **Next** |
| **L2** | **CarPlay Driving-Task** surface — list of days/stops, next-stop info card, POI cards, briefing playback, push-to-talk adjust; nav handed to Maps | RN+Expo car scene | **Apple entitlement review** | **Later** |
| **L3** | **Android Auto POI** surface — equivalent templates (`PlaceListMapTemplate` etc.) | RN+Expo car scene (AA beta) | **Google pre-launch approval** | **Later** |
| **L4** | Live updates (push when a tripmate edits), proactive "leave now", richer guidance | Needs T-007 (hosted store) + push | Both | **Optional** |

**L0+L1 deliver the user's three goals in a degraded-but-real form on every phone/car** (hear
summaries, hear the next activity, voice-adjust over Bluetooth). **L2/L3 add the on-screen
in-dash experience** and are the entitlement-gated phase.

### D3 — CarPlay category: **Driving Task**, not Navigation

We apply for `com.apple.developer.carplay-driving-task` (Android Auto: **POI** category). We
**do not** build turn-by-turn — we present the plan and **hand off** to Maps. Rationale:

- It is the honest category fit ("a quick task while driving"), so it survives review.
- It avoids building/maintaining a navigation engine to compete with Maps.
- The itinerary already carries `googleMapsUri` / per-segment `googleMapsUrl` for hand-off.
- The spoken **briefing** and **push-to-talk** ride *inside* this app (its own audio session);
  they do not need the Audio or Communication entitlement, which we cannot also hold.

If briefings later become the dominant use, an **Audio**-category sibling is a fallback — but
that is a different entitlement and likely a separate app, so we treat it as a last resort.

> **Amendment (2026-06-25): live navigation as a product goal.** After this ADR was written,
> first-class **live navigation** (plus camera/sensors and future desktop) became an explicit
> requirement, and the cross-platform shape is now owned by
> [ADR-0004](0004-cross-platform-client-architecture.md). The decision here is **unchanged for
> Phase A**: keep **Driving Task / POI + hand-off to Maps**, and expose live *glanceable*
> guidance (ETA / next turn / "leave now") through ADR-0004's `NavPort`. Branded **turn-by-turn**
> is **Phase B** — a swap-in `MapboxNavProvider` behind the same `NavPort`, at which point we'd
> upgrade to the Apple **Navigation** entitlement (`carplay-maps`) and the Android Auto
> **NAVIGATION** category. See [ADR-0004 §D4](0004-cross-platform-client-architecture.md).

### D4 — Voice pipeline (read & adjust)

```
push-to-talk (car button / Siri) → STT → POST /api/incar/voice
   → orchestrator.consult|refine → concise speakable reply + diff
   → on-device TTS (AVSpeechSynthesizer / Android TextToSpeech)
   → if the turn proposes a change: speak it, require a yes/no confirm, then apply
```

- **STT/TTS are on-device** first (Apple Speech / Android `SpeechRecognizer` + the platform
  TTS) to minimise latency and cost; a server Whisper path is a fallback for accuracy.
- The **agent stays server-side** — the car/app never holds LLM keys, and the heavy
  summarisation runs in `withTelemetry`-wrapped endpoints (cost + errors stay observable).
- **Adjust is confirmed, never silent.** A change turn returns `pendingChange` (a `refine`
  preview + a one-line spoken summary); the plan is only written after a spoken "yes". This
  keeps "read & adjust" safe and reversible (versioning already snapshots every write).
- **Driving-safety constraints** baked into the endpoint contract: replies are capped to a
  short speakable length, one decision per turn, barge-in friendly, no long reading while
  the vehicle reports motion.

### D5 — Auth for native/in-car clients

- Add a **bearer-token** path (`Authorization: Bearer …`) accepted alongside the session
  cookie; reuse the existing hashed-token store, scoped/labelled as a client token.
- The **phone app authenticates** (existing local/Google flows) and mints the token; the
  **CarPlay/AA scene never logs in** — it inherits the session. No keyboards in the car.
- Mint via an OAuth-style device/PKCE flow or a personal-access-token issued from the phone;
  decide in implementation (tracked in T-009). Same-origin CSRF guard stays for browser
  callers; bearer callers are exempt by construction (no ambient cookie).

## Client framework — reconciliation with ADR-0002

ADR-0002 already chose **React Native + Expo** for the native companion app (Windows dev box +
EAS cloud iOS builds + TS/zod domain reuse). This ADR **inherits that** and adds the car
surfaces *inside the same app* via `react-native-carplay`:

| Concern | Resolution |
|---|---|
| Does RN+Expo support CarPlay/AA? | Yes via `react-native-carplay` (CarPlay stable; **AA 2.4.0 beta**), custom dev client + EAS, two-scene split. Not Expo Go. |
| New architecture | Use the `@g4rb4g3` fork (tracks Expo SDK 53 / RN 0.76+ / new arch); accept community-bridge risk. |
| Avoid a second codebase | Car scene is more screens in the ADR-0002 app; domain (`schemas.ts`, money, API client) shared via the monorepo. |
| Mac requirement | None new — EAS builds iOS in the cloud (ADR-0002). Apple Developer account already required. |

So the car work is **additive to ADR-0002**, not a new platform decision — consistent with the
"native is an additive phase, not a rewrite" stance there. [ADR-0004](0004-cross-platform-client-architecture.md)
now generalises this into the full client matrix (web/desktop/mobile/car) via a shared core +
capability ports; the car scene is one consumer of that core.

## Backend API surface (Phase 0 / T-009, this repo)

New, slim, bearer-authed, telemetry-wrapped endpoints under `/api/incar/*` (names indicative):

- `GET /api/incar/trips` — active/upcoming trips, minimal fields for a `CPListTemplate`.
- `GET /api/incar/trips/{id}/today` — today's stops, times, the next leg, day summary.
- `GET /api/incar/trips/{id}/next` — the single next activity (drive-to + ETA + hand-off URL).
- `GET /api/incar/trips/{id}/narration?scope=day|next` — **server-built, TTS-ready** prose
  (short, no markup), so the LLM summarisation runs once server-side, not per device.
- `POST /api/incar/voice` — `{ tripId, transcript }` → `{ speak, pendingChange?, readiness }`,
  wrapping `consult`/`refine` and returning a confirm-first diff (D4).

Each reuses existing services and `withTelemetry("incar.*", …)` so in-car usage is costed and
debuggable like every other route.

## Consequences

**Positive**
- The **backend layer (L0) and Siri/Bluetooth path (L1) ship real in-car value with no Apple/
  Google gate and no app-store wait** — the user's three goals work in any car, phone-only.
- The car UI is **additive to the ADR-0002 app**: one codebase, shared domain, EAS builds.
- We **don't build a navigation engine** — Driving-Task/POI + Maps hand-off is far less work
  and survives review.
- Server-side narration + server-side agent keep **cost, keys, and observability centralised**.

**Negative / costs**
- L2/L3 are **entitlement-gated** (Apple per-category review; Google pre-launch approval) —
  acceptance is not guaranteed and the categories are an imperfect fit; expect iteration.
- Riding **community bridges** (`react-native-carplay`, AA still **beta**) on a maturing new
  architecture — upgrade and breakage risk, thinner support than first-party.
- A **voice pipeline** (STT/TTS, barge-in, confirm-before-apply, motion gating) is real work
  with its own latency and accuracy tuning.
- **No keyboard in the car** ⇒ all car input is voice or taps; complex edits stay on the phone.

**Risks**
- **Driver distraction / safety review** — must respect template limits, speakable-length caps,
  one-decision-per-turn, and motion gating, or fail platform review.
- **Live, multi-device correctness** (L4) depends on **T-007** (hosted store + push); the local
  JSON store cannot drive real-time in-car updates across devices.
- **Voice mis-recognition writing the wrong change** — mitigated by mandatory spoken confirm +
  versioned, restorable writes.
- **Android voice flux** — Assistant→Gemini transition means the Android voice entry point is a
  moving target; we keep the entry **in-app** to stay independent of it.

## Open questions

1. **Token model for D5** — OAuth device/PKCE vs phone-issued personal-access-token; expiry,
   revocation, and per-client scoping.
2. **STT/TTS placement** — on-device only, or a server Whisper fallback for accuracy in road noise?
3. **Confirm-before-apply UX** — is a single spoken yes/no enough, or do multi-step edits need a
   phone confirmation when stopped?
4. Do we ship **L1 (Siri/Bluetooth) standalone** as a product increment before committing to the
   entitlement review for L2/L3?
5. **Briefing audio** — synthesised on-device each time, or pre-rendered server audio cached per
   day (enables a true "podcast" briefing but adds storage/TTS cost)?

## References

- [Requesting CarPlay Entitlements — Apple](https://developer.apple.com/documentation/carplay/requesting-carplay-entitlements)
- [Turbocharge your app for CarPlay — WWDC25](https://developer.apple.com/videos/play/wwdc2025/216/)
- [Use the Android for Cars App Library — Android Developers](https://developer.android.com/training/cars/apps)
- [Build a point of interest app — Android for Cars](https://developer.android.com/training/cars/apps/poi)
- [Car app quality guidelines — Android Developers](https://developer.android.com/docs/quality-guidelines/car-app-quality)
- [react-native-carplay (CarPlay + Android Auto)](https://github.com/birkir/react-native-carplay)
- [@g4rb4g3/react-native-carplay — Expo SDK 53 / new arch](https://www.npmjs.com/package/@g4rb4g3/react-native-carplay)
- [expo-config-carplay-plugin (KMalkowski)](https://github.com/KMalkowski/expo-config-carplay-plugin)
- [Gemini to replace Google Assistant in 2026 — 9to5Google](https://9to5google.com/2025/12/19/google-assistant-gemini-2026/)
- [ADR-0002 — Photo ingestion & auto-attach clients](0002-photo-ingestion-clients.md) (RN+Expo decision)
