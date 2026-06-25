/**
 * Shared primitives for capability ports.
 *
 * Ports are the seam from ADR-0004 §D3: platform-specific capabilities are declared
 * here as framework-agnostic interfaces, and each client (web, Tauri desktop, Expo
 * mobile) supplies an implementation. Domain and UI code depend on the port, never on
 * a platform API — so adding a platform is "implement the ports", not a fork.
 */

/** Handle returned by a subscription; call it to stop receiving updates. */
export type Unsubscribe = () => void;

/** Outcome of a permission prompt, normalised across platforms. */
export type PermissionState = "granted" | "limited" | "denied" | "unavailable";

/** A geographic point, used by location, camera, media, and navigation ports. */
export interface GeoCoordinate {
  lat: number;
  lng: number;
}
