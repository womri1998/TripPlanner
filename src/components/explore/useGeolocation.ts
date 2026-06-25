"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type GeoPosition = {
  lat: number;
  lng: number;
  accuracy?: number;
  /** Degrees clockwise from north, when the device reports it. */
  heading?: number | null;
  speed?: number | null;
  /** Epoch milliseconds. */
  t: number;
};

export type GeoStatus = "idle" | "locating" | "watching" | "denied" | "unsupported" | "error";

/**
 * Opt-in wrapper over `navigator.geolocation.watchPosition`. Geolocation needs a
 * secure context (HTTPS or localhost); when unavailable the hook reports
 * "unsupported" so the UI can explain rather than silently do nothing.
 */
export function useGeolocation(): {
  position: GeoPosition | null;
  status: GeoStatus;
  error: string | null;
  start: () => void;
  stop: () => void;
} {
  const [position, setPosition] = useState<GeoPosition | null>(null);
  const [status, setStatus] = useState<GeoStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const watchId = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (watchId.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    setStatus("idle");
  }, []);

  const start = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("unsupported");
      setError("This device or browser does not expose location.");
      return;
    }
    if (watchId.current !== null) return;
    setStatus("locating");
    setError(null);
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        setStatus("watching");
        setPosition({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          heading: pos.coords.heading,
          speed: pos.coords.speed,
          t: pos.timestamp
        });
      },
      (err) => {
        setStatus(err.code === err.PERMISSION_DENIED ? "denied" : "error");
        setError(err.message || "Could not read your location.");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
  }, []);

  useEffect(() => () => stop(), [stop]);

  return { position, status, error, start, stop };
}
