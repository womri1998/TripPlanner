# ADR-0004 — Cross-platform client architecture & shared core

- **Status:** Proposed
- **Date:** 2026-06-25
- **Deciders:** @womri1998
- **Related:** [ADR-0002](0002-photo-ingestion-clients.md) (RN+Expo native client), [ADR-0003](0003-in-car-clients.md) (in-car surfaces); `TASKS.md` T-007 (deployment-grade storage), T-009 (in-car backend), T-010 (shared core)

## Context

The client target matrix has grown well past what ADR-0002/0003 assumed. We now want:

- **Web** — exists (Next.js).
- **iOS & Android native apps** — with **camera**, **device sensors** (motion/GPS/etc.), and
  **live navigation**, at the **best UX** we can deliver.
- **In-car** — CarPlay & Android Auto ([ADR-0003](0003-in-car-clients.md)).
- **Future, lower priority** — **Windows, macOS, and Linux** desktop apps.

ADR-0002 chose **React Native + Expo** for the native (photo) client; ADR-0003 layered the
in-car surfaces on top. Both **implicitly assumed RN+Expo could be the *universal* client.**
The desktop + Linux + live-navigation requirements **break that assumption**, so we need an
explicit decision about what is actually shared across all surfaces and what is necessarily
per-platform. (The [native-mobile-foundation] note already anticipated this: "web can't do
native → it's a monorepo/shared-core refactor, not a bolt-on.")

### Grounding facts (researched 2026-06-25)

- **Expo has no desktop target** — officially iOS/Android/web only. RN on desktop means the
  out-of-tree `react-native-windows` / `react-native-macos` plus a *best-effort* community
  `expo-desktop` shim (no prebuild/CNG, trails the SDK). **Linux has no React Native target at
  all.** So "RN everywhere" cannot reach Linux and is fragile on Win/macOS.
- **Tauri 2** ships **desktop (Windows/macOS/Linux) *and* mobile (iOS/Android)**: a web
  frontend + Rust core, OS-native WebView (tiny binaries), with native plugins (camera,
  geolocation, sensors; custom plugins in Swift/Kotlin). It reuses a **web** UI, not an RN one.
- **Camera + sensors in RN are well-supported:** `expo-camera` / `react-native-vision-camera`,
  `expo-sensors` (accel/gyro/magnetometer/barometer/motion), `expo-location` with background
  updates. No architectural risk.
- **Live turn-by-turn in RN is the fragile part:** the **Mapbox Navigation SDK** is reachable
  only through *community* RN wrappers (no official bindings; NDK-version friction), though it
  does include a CarPlay nav UI. Google's Navigation SDK has no first-class RN story.

## Decision

### D1 — The shared spine is the **backend + a pure-TS core**, not a universal UI

Adopt a **monorepo** with `packages/core` (framework-agnostic TypeScript), consumed by every
client and by the backend:

- **Domain:** the existing zod schemas (`schemas.ts`, `providerSchemas.ts`), constraint engine,
  money/geo/units, taste/cost models.
- **API client:** typed wrappers over the backend (incl. the in-car `/api/incar/*` of ADR-0003).
- **Capability ports:** abstract interfaces (D3) for everything platform-specific.

`packages/core` contains **no React, no DOM, no RN, no Node-only APIs** — so it imports cleanly
into Next.js, React Native, a Tauri webview, and the backend alike. The backend (this repo)
remains the single **client-agnostic** API, exactly as ADR-0001/0002 established.

### D2 — Two UI families, meeting only at the core

There is no single UI framework that covers web + mobile + car + Win/macOS/**Linux** well. We
**accept two view layers** rather than force a leaky universal one:

| Surface | UI tech | Reuses | Capability impl |
|---|---|---|---|
| **Web** | React-DOM (Next.js) | ← shares with Desktop | browser APIs / hand-off |
| **Desktop** (Win/macOS/**Linux**) | **Tauri 2** shell over the web UI | ← shares with Web | Tauri plugins |
| **Mobile** (iOS/Android) | **React Native + Expo** (ADR-0002) | ← shares with Car | Expo / native modules |
| **Car** (CarPlay/Android Auto) | `react-native-carplay` (ADR-0003) | ← shares with Mobile | inherits mobile |
| **All** | — | **`packages/core` + backend** | — |

So the architecture is **one backend + one core + two UI families** (React-DOM for web/desktop,
RN for mobile/car). Shared **design tokens** (the existing CSS color tokens from the UX polish
pass) keep the two families visually consistent; we do **not** mandate a single cross-renderer
component library (revisit `react-native-web`/Tamagui only if the duplication hurts — Linux
still blocks collapsing to one RN family regardless).

### D3 — Capability ports are the portability mechanism

Native capabilities are defined as **abstract ports in `packages/core`** and implemented per
platform. Domain and UI code depend only on the port, never on a platform API:

| Port | Web | Desktop (Tauri) | Mobile (RN/Expo) |
|---|---|---|---|
| `CameraPort` | `getUserMedia` / file input | Tauri camera plugin | `expo-camera` / vision-camera |
| `SensorPort` | `DeviceMotion`/`Orientation` (limited) | Tauri/native plugin | `expo-sensors` |
| `LocationPort` | Geolocation API | Tauri geolocation | `expo-location` (+ background) |
| `NavPort` | hand-off deep link | hand-off deep link | hand-off **now**, Mapbox **later** (D4) |
| `MediaLibraryPort` | upload (ADR-0002 L1) | file picker | `expo-media-library` (ADR-0002 L2) |
| `NotificationPort` / `StoragePort` / `AuthTokenPort` | per platform | per platform | per platform |

**Adding a platform = implementing the ports** — no domain or screen rewrites. This is what
makes "future Windows/macOS/Linux" genuinely *additive* rather than a fork.

### D4 — Live navigation: glanceable + hand-off now, branded turn-by-turn behind `NavPort` later

This is the **recommended** path (refining ADR-0003 D3 rather than discarding it):

- **Phase A (now):** `NavPort` exposes **live glanceable guidance** — ETA, the next turn, a
  "leave now" nudge — computed from `LocationPort` + the itinerary, plus a **hand-off deep link**
  that launches Apple/Google Maps for the actual turn-by-turn. CarPlay stays **Driving Task**,
  Android Auto stays **POI** (no Navigation entitlement, no nav SDK). It already *feels* live.
- **Phase B (optional, later):** implement a `MapboxNavProvider` for the **same `NavPort`** to
  render **branded turn-by-turn** in-app and on the car screen. This is the point where we'd
  request Apple's **Navigation** entitlement (`carplay-maps`) and Android Auto's **NAVIGATION**
  category, and take on the community Mapbox-wrapper dependency.

**Why staged:** it defers the fragile, heavy nav SDK and the stricter entitlement until the
product justifies them, while the **port boundary guarantees Phase B is a swap-in, not a
rewrite.** "Best UX" is preserved as a clear upgrade, not a day-one tax.

### D5 — Desktop = **Tauri**, not RN-desktop

- Tauri 2 covers **Win/macOS/Linux** (RN cannot do Linux), reuses the **web** React UI, has
  native camera/sensor/location plugins, and ships tiny binaries.
- **Rejected: `react-native-windows`/`macos`** — no Linux, no Expo, out-of-tree fragility, and
  it would fork the RN UI for only partial coverage.
- Desktop is **explicitly lower priority**; the only obligation *now* is to keep the web view
  layer **shell-ready** (no assumptions that hard-require a Next.js server in the rendered UI),
  so a Tauri shell is additive later. No desktop code is written in this phase.

## Migration / sequencing

Each step is additive; the **backend never forks**:

1. **Extract `packages/core`** from today's `src/` (schemas, constraint engine, api client,
   money/geo). Highest-leverage, do-it-early. Backend imports `core` unchanged. *(T-010)*
2. Stand up the **RN+Expo app** on `core` (ADR-0002 L2 + ADR-0003 L0/L1).
3. Implement **capability ports** for camera/sensors/location + `NavPort` Phase A.
4. *(Later)* **Tauri desktop** shell over the web UI; implement its ports.
5. *(Optional)* **Phase B live nav** behind `NavPort`; pursue the Navigation entitlement.

## Consequences

**Positive**
- Every surface — web, desktop, mobile, car — reuses **one domain core and one backend**.
- "Future Windows/macOS/**Linux**" and new sensors are **additive** (implement the ports).
- Live-nav "best UX" is an **upgrade behind a stable interface**, not a rewrite.
- Honest, durable boundary: we stop pretending one UI framework spans everything.

**Negative / costs**
- **Two view layers** to maintain (React-DOM web/desktop vs RN mobile/car) — mitigated by the
  shared core + shared design tokens, but real duplication at the screen level.
- **Monorepo tooling** (pnpm workspaces + Turborepo/Nx) and the discipline to keep `core`
  framework-agnostic (no React/DOM/RN/Node-only leakage).
- We deliberately use **each immature tool only where it's strong** — Tauri for desktop, RN for
  mobile — rather than chasing Tauri-mobile or RN-desktop to collapse the split.
- **Phase B** inherits the community Mapbox-wrapper / NDK risk on the critical path.

**Risks**
- **Design-system drift** between the two UI families — mitigate with shared tokens and, if it
  hurts, a shared primitive layer later.
- **Capability-port leakage** (a platform API sneaking into `core`/screens) erodes the whole
  benefit — needs lint/boundary enforcement.
- Tauri-mobile and RN-desktop maturity could tempt premature unification; resist until proven.

## Open questions

1. **Monorepo tooling** — pnpm + Turborepo vs Nx (shared with ADR-0002's open question).
2. **Shared UI primitives** across React-DOM and RN (e.g. Tamagui / `react-native-web`) or keep
   the two families fully separate? Default: separate, revisit on pain.
3. **Tauri vs Electron** for desktop — Tauri recommended (size/Rust/native plugins); revisit only
   if a hard Chromium-only web dependency appears.
4. Should the **web UI** itself be refactored toward shell-readiness now, or only when desktop
   is actually scheduled?

## References

- [Expo additional platform support (out-of-tree)](https://docs.expo.dev/modules/additional-platform-support/)
- [expo-desktop — userland Expo on RN-Windows/macOS](https://github.com/shirakaba/expo-desktop)
- [Tauri 2.0 stable (desktop + mobile)](https://v2.tauri.app/blog/tauri-20/)
- [react-native-mapbox-navigation (community wrapper)](https://github.com/homeeondemand/react-native-mapbox-navigation)
- [Mapbox Navigation SDK for mobile](https://www.mapbox.com/navigation-mobile)
- [ADR-0002 — RN+Expo native client](0002-photo-ingestion-clients.md) · [ADR-0003 — In-car clients](0003-in-car-clients.md)
