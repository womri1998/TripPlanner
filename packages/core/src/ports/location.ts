import type { Unsubscribe } from "./types";

/** A single position fix. Fields beyond lat/lng are present when the platform exposes them. */
export interface GeoPosition {
  lat: number;
  lng: number;
  /** Horizontal accuracy in metres. */
  accuracy?: number;
  /** Metres above sea level. */
  altitude?: number;
  /** Heading in degrees from true north (0–360). */
  heading?: number;
  /** Ground speed in metres per second. */
  speed?: number;
  /** Fix time, epoch milliseconds. */
  timestamp: number;
}

export interface WatchOptions {
  /** Request continued updates while backgrounded (drives "leave now" + live nav). */
  backgroundUpdates?: boolean;
  /** Minimum movement (metres) before a new update is delivered. */
  distanceIntervalM?: number;
}

/**
 * Device location. Web → Geolocation API; Expo → `expo-location` (with background
 * updates); Tauri → geolocation plugin. The live-nav glances (NavPort) are computed
 * from this stream against the itinerary.
 */
export interface LocationPort {
  getCurrent(): Promise<GeoPosition>;
  watch(onUpdate: (position: GeoPosition) => void, options?: WatchOptions): Unsubscribe;
}
