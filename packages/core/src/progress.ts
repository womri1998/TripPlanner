import { z } from "zod";
import { haversineMeters, LatLng } from "./geo";

/**
 * GPS-inferred trip progress.
 *
 * The app records a breadcrumb trail of the traveller's location, then *derives*
 * which planned stops were actually visited — nothing here mutates the plan. A
 * stop counts as visited only when the trail lingers near it (a brief pass-through
 * does not count), which keeps "you've been here" honest. Pure + SDK-free so it
 * unit-tests cleanly and can run identically on the client (drafts) or server.
 */

/** A single recorded location fix. `t` is epoch milliseconds. */
export const trailPointSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  t: z.number().int().nonnegative(),
  accuracy: z.number().nonnegative().optional()
});

/** An inferred (or manually marked) visit to a planned stop. */
export const visitSchema = z.object({
  stopId: z.string(),
  dayNumber: z.number().int().positive(),
  arrivedAt: z.string(),
  dwellMinutes: z.number().int().nonnegative(),
  source: z.enum(["inferred", "manual"]),
  /** Explicit departure time ("I'm leaving now"); overrides the planned stay length. */
  departedAt: z.string().optional()
});

export type TrailPoint = z.infer<typeof trailPointSchema>;
export type Visit = z.infer<typeof visitSchema>;

/** A planned stop reduced to what visit inference needs. */
export type VisitTarget = {
  stopId: string;
  dayNumber: number;
  coordinates: LatLng;
};

export type InferVisitsOptions = {
  /** How close the trail must come to count as "at" the stop. */
  radiusM?: number;
  /** How long the trail must linger to count as a visit (rejects pass-through). */
  dwellMinutes?: number;
};

const DEFAULT_RADIUS_M = 80;
const DEFAULT_DWELL_MINUTES = 10;

/**
 * Infer visited stops from a location trail. For each target we find the longest
 * contiguous run of in-radius fixes (a "cluster") and treat its time span as the
 * dwell; the stop is visited when that dwell clears the threshold. Returns visits
 * sorted by arrival time so callers see them in the order they actually happened.
 */
export const inferVisits = (
  targets: VisitTarget[],
  trail: TrailPoint[],
  options: InferVisitsOptions = {}
): Visit[] => {
  const radiusM = options.radiusM ?? DEFAULT_RADIUS_M;
  const dwellMs = (options.dwellMinutes ?? DEFAULT_DWELL_MINUTES) * 60_000;
  const sorted = [...trail].sort((a, b) => a.t - b.t);

  const visits: Visit[] = [];
  for (const target of targets) {
    let bestDwellMs = 0;
    let bestStartT: number | null = null;
    let clusterStart: number | null = null;
    let clusterEnd = 0;

    const closeCluster = (): void => {
      if (clusterStart === null) return;
      const dwell = clusterEnd - clusterStart;
      if (dwell > bestDwellMs) {
        bestDwellMs = dwell;
        bestStartT = clusterStart;
      }
      clusterStart = null;
    };

    for (const point of sorted) {
      if (haversineMeters(point, target.coordinates) <= radiusM) {
        if (clusterStart === null) clusterStart = point.t;
        clusterEnd = point.t;
      } else {
        closeCluster();
      }
    }
    closeCluster();

    if (bestDwellMs >= dwellMs && bestStartT !== null) {
      visits.push({
        stopId: target.stopId,
        dayNumber: target.dayNumber,
        arrivedAt: new Date(bestStartT).toISOString(),
        dwellMinutes: Math.round(bestDwellMs / 60_000),
        source: "inferred"
      });
    }
  }

  return visits.sort((a, b) => a.arrivedAt.localeCompare(b.arrivedAt));
};

/**
 * Apply manual overrides on top of inferred visits. `overrides[stopId] === true`
 * confirms a visit the trail may have missed; `=== false` clears one the trail
 * inferred. Manual entries are tagged `source: "manual"` so the UI can show them.
 */
export const applyVisitOverrides = (
  inferred: Visit[],
  overrides: Record<string, boolean>,
  targets: VisitTarget[]
): Visit[] => {
  const byStop = new Map<string, Visit>();
  for (const visit of inferred) byStop.set(visit.stopId, visit);
  for (const [stopId, visited] of Object.entries(overrides)) {
    if (!visited) {
      byStop.delete(stopId);
      continue;
    }
    const existing = byStop.get(stopId);
    byStop.set(stopId, existing
      ? { ...existing, source: "manual" }
      : {
          stopId,
          dayNumber: targets.find((target) => target.stopId === stopId)?.dayNumber ?? 1,
          arrivedAt: new Date().toISOString(),
          dwellMinutes: 0,
          source: "manual"
        });
  }
  return [...byStop.values()].sort((a, b) => a.arrivedAt.localeCompare(b.arrivedAt));
};

/** Stamp explicit departure times onto the matching visits (by stopId). */
export const attachDepartures = (visits: Visit[], departures: Record<string, string>): Visit[] =>
  visits.map((visit) => (departures[visit.stopId] ? { ...visit, departedAt: departures[visit.stopId] } : visit));
