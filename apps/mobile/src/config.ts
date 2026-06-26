/**
 * Backend origin the app talks to.
 *
 * On a *physical* iPhone, `localhost` is the phone, not your computer — so set this to your
 * dev machine's LAN IP (e.g. http://192.168.1.20:3000) via an EXPO_PUBLIC_ env var. Put it in
 * `apps/mobile/.env` (Expo auto-loads it):
 *
 *   EXPO_PUBLIC_API_BASE_URL=http://192.168.1.20:3000
 *
 * The backend must be running and reachable from the phone (same Wi-Fi). Per the OneDrive
 * gotcha, run it with `npm run build && npm run start`, not `next dev`.
 */
export const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:3000";

/** localhost only works in the iOS Simulator; a physical device needs a LAN IP. */
export const API_BASE_URL_IS_DEFAULT = !process.env.EXPO_PUBLIC_API_BASE_URL;
