# TripPlanner mobile (Expo / React Native)

The iOS + Android client from [ADR-0004](../../docs/adr/0004-cross-platform-client-architecture.md).
It consumes the shared `@tripplanner/core` (domain, schemas, capability ports, API client) and
talks to the **existing backend** over HTTP with a bearer token (ADR-0003 §D5) — no separate
mobile backend.

> **Status: first vertical slice.** Sign in → your trips → a trip's itinerary (days + stops).
> This proves the whole pipeline end-to-end (Expo → core → API client → bearer auth → backend).
> The remaining web features are ported screen by screen on top of this foundation.

## Run it on your iPhone (Expo Go — no Mac or Apple account needed)

1. **Start the backend** on your computer (per the OneDrive gotcha, build + start, not `next dev`):
   ```powershell
   # repo root
   npm run build
   npm run start          # serves on http://localhost:3000
   ```

2. **Point the app at your computer's LAN IP** (localhost is the *phone* on a physical device):
   ```powershell
   ipconfig                # note the IPv4 Address, e.g. 192.168.1.20
   ```
   ```bash
   # apps/mobile
   cp .env.example .env    # then edit EXPO_PUBLIC_API_BASE_URL to http://<that-IP>:3000
   ```

3. **Install + start Metro:**
   ```bash
   cd apps/mobile
   npm install
   npx expo install --fix  # reconcile native-module versions to the installed Expo SDK
   npx expo start
   ```

4. **On the iPhone:** install **Expo Go** from the App Store, make sure the phone is on the
   **same Wi-Fi** as your computer, then scan the QR code from the terminal. If the LAN is
   locked down, run `npx expo start --tunnel` instead.

5. **Sign in** with a local account you created on the web app. (Google sign-in is web-only for
   now; create a local password account to test mobile.)

## How `@tripplanner/core` resolves

There is **no npm-workspace install** (deliberate — ADR-0004; workspace symlinks fight OneDrive).
[`metro.config.js`](metro.config.js) maps `@tripplanner/core` to `../../packages/core/src` via
`watchFolders` + `extraNodeModules`, and [`tsconfig.json`](tsconfig.json) mirrors it with `paths`
for the type-checker/editor. Core's only runtime dependency, `zod`, resolves from the repo-root
`node_modules`.

## Troubleshooting

- **"Couldn't reach the server" on sign-in** → backend not running, wrong LAN IP, or phone on a
  different network. Verify `http://<IP>:3000` opens in the phone's browser.
- **Metro can't resolve `@tripplanner/core`** → restart with `npx expo start -c` to clear the cache.
- **Version mismatch warnings** → `npx expo install --fix`.
