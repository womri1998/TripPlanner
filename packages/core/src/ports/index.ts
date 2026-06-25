/**
 * Capability ports (ADR-0004 §D3) — the seam between the framework-agnostic core and each
 * platform's native abilities. A client provides a {@link Capabilities} bag; domain and UI
 * code consume the interfaces and never touch a platform API directly.
 */
export * from "./types";
export * from "./location";
export * from "./sensor";
export * from "./camera";
export * from "./mediaLibrary";
export * from "./nav";
export * from "./notification";
export * from "./storage";

import type { CameraPort } from "./camera";
import type { LocationPort } from "./location";
import type { MediaLibraryPort } from "./mediaLibrary";
import type { NavPort } from "./nav";
import type { NotificationPort } from "./notification";
import type { SensorPort } from "./sensor";
import type { AuthTokenPort, StoragePort } from "./storage";

/**
 * The full set of platform capabilities, assembled once per client at startup and injected
 * where needed. Every member is optional so a platform can supply only what it supports
 * (e.g. web omits the native media library; a read-only surface omits the camera).
 */
export interface Capabilities {
  location?: LocationPort;
  sensors?: SensorPort;
  camera?: CameraPort;
  mediaLibrary?: MediaLibraryPort;
  nav?: NavPort;
  notifications?: NotificationPort;
  storage?: StoragePort;
  authToken?: AuthTokenPort;
}
