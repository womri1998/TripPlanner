# @tripplanner/core

The **framework-agnostic domain core**, shared by every client (web, desktop, mobile, car)
and by the backend. This is the shared spine from
[ADR-0004](../../docs/adr/0004-cross-platform-client-architecture.md): no single UI framework
spans all our targets, so the thing that's actually shared is the domain + the backend, not a
universal UI.

## What's in here

- **Domain** — zod schemas (`schemas.ts`, `providerSchemas.ts`), the deterministic
  `constraintEngine`, money/geo/units, and the estimate/meal/transport/weather/taste models.
- **Capability ports** (`ports/`) — abstract interfaces for platform-specific abilities
  (`LocationPort`, `SensorPort`, `CameraPort`, `MediaLibraryPort`, `NavPort`,
  `NotificationPort`, `StoragePort`, `AuthTokenPort`). Each client supplies implementations;
  domain and UI code depend only on these interfaces.

## Boundary rule (do not break)

Nothing in this package may import **react**, **react-dom**, **react-native**, **next**, or
**Node-only** modules (`fs`, `path`, `crypto`, …). Keep it pure TypeScript so it imports
cleanly into Next.js, React Native (Expo), a Tauri webview, and the backend alike.

`tsconfig.json` here type-checks the package in isolation (`lib: ["es2022"]`, no DOM, no Node
types) precisely so a forbidden import fails fast:

```bash
npx tsc -p packages/core --noEmit
```

## How it's consumed (today)

In this repo the package is resolved to **TypeScript source** via `tsconfig` `paths` and the
Vitest alias — no build step, no workspace install (deliberately: the monorepo tool choice,
pnpm/Turborepo vs Nx, is an open question in ADR-0004, and workspace symlinks fight the
OneDrive/Windows setup). Import it as:

```ts
import { tripPlanSchema, type TripPlan } from "@tripplanner/core/schemas";
import type { NavPort, Capabilities } from "@tripplanner/core/ports";
```

Future RN/desktop consumers can resolve the same source through a monorepo tool or add a build
step to emit JS + `.d.ts`; the `exports` map in `package.json` already points at the entry
points.
