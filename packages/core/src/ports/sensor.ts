import type { Unsubscribe } from "./types";

export type SensorKind = "accelerometer" | "gyroscope" | "magnetometer" | "barometer" | "deviceMotion";

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

/** A reading from one sensor. `vector` for 3-axis sensors; `pressure` (hPa) for the barometer. */
export interface SensorSample {
  kind: SensorKind;
  vector?: Vector3;
  /** Barometric pressure in hectopascals. */
  pressure?: number;
  /** Sample time, epoch milliseconds. */
  timestamp: number;
}

/**
 * Device motion sensors. Web → DeviceMotion/DeviceOrientation (limited, permission-gated);
 * Expo → `expo-sensors`; Tauri → native plugin. Used for orientation-aware UX and, with
 * LocationPort, dead-reckoning during brief GPS gaps.
 */
export interface SensorPort {
  isAvailable(kind: SensorKind): Promise<boolean>;
  /** Subscribe to a sensor; `intervalMs` is a hint for the sampling rate. */
  watch(kind: SensorKind, onSample: (sample: SensorSample) => void, intervalMs?: number): Unsubscribe;
}
