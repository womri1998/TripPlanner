"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExploreItem, PlannedStopRef } from "@tripplanner/core/explore";
import { buildNudges, FoodSuggestion, Nudge } from "@tripplanner/core/nudges";
import { applyVisitOverrides, attachDepartures, inferVisits, TrailPoint, Visit, VisitTarget } from "@tripplanner/core/progress";
import { inferActivityType } from "@tripplanner/core/activityTypes";
import { haversineMeters } from "@tripplanner/core/geo";
import { TripPlan } from "@tripplanner/core/schemas";
import { GeoPosition, useGeolocation } from "./useGeolocation";

/** Refetch nearby places once the traveller has moved this far from the last fetch. */
const REFETCH_METERS = 75;
/** How often to flush the trail / recompute progress while tracking. */
const PROGRESS_INTERVAL_MS = 15_000;
const MAX_CLIENT_TRAIL = 2000;

const toPlannedRefs = (plan: TripPlan): PlannedStopRef[] =>
  plan.days.flatMap((day) =>
    day.stops
      .filter((stop): stop is typeof stop & { coordinates: { lat: number; lng: number } } => Boolean(stop.coordinates))
      .map((stop) => ({
        stopId: stop.id,
        placeId: stop.placeId,
        dayNumber: day.dayNumber,
        name: stop.name,
        category: stop.category,
        activityType: stop.activityType,
        coordinates: stop.coordinates,
        rating: stop.rating,
        userRatingCount: stop.userRatingCount,
        priceLevel: stop.priceLevel,
        costLevel: stop.costLevel,
        estimatedDurationMinutes: stop.estimatedDurationMinutes,
        googleMapsUri: stop.googleMapsUri
      }))
  );

const planTargets = (plan: TripPlan): VisitTarget[] =>
  toPlannedRefs(plan).map((ref) => ({ stopId: ref.stopId, dayNumber: ref.dayNumber, coordinates: ref.coordinates }));

const toTrailPoint = (position: GeoPosition): TrailPoint => ({
  lat: position.lat,
  lng: position.lng,
  t: position.t,
  accuracy: position.accuracy
});

/** Pull live food candidates out of the explore results to enrich a "go eat" nudge. */
const foodSuggestions = (items: ExploreItem[]): FoodSuggestion[] =>
  items
    .filter((item) => {
      const type = item.place.activityType ?? inferActivityType(item.place.category, item.place.name);
      return type === "food" || type === "nightlife";
    })
    .map((item) => {
      const walk = item.travel.find((leg) => leg.mode === "walking" && leg.status === "available");
      return {
        name: item.place.name,
        coordinates: item.place.coordinates,
        mode: walk ? ("walking" as const) : undefined,
        minutes: walk?.minutes,
        mapsUrl: item.place.googleMapsUri
      };
    });

export type ExploreState = {
  position: GeoPosition | null;
  geoStatus: ReturnType<typeof useGeolocation>["status"];
  geoError: string | null;
  startTracking: () => void;
  stopTracking: () => void;
  items: ExploreItem[];
  loading: boolean;
  error: string | null;
  radiusM: number;
  setRadiusM: (value: number) => void;
  visitedStopIds: string[];
  visits: Visit[];
  nudges: Nudge[];
  lastUpdated: number | null;
  refresh: () => void;
  markVisited: (stopId: string, visited: boolean) => void;
  departNow: (stopId: string) => void;
};

export function useExplore(args: {
  tripId: string;
  plan: TripPlan;
  isServerTrip: boolean;
  interests: string[];
}): ExploreState {
  const { tripId, plan, isServerTrip, interests } = args;
  const geo = useGeolocation();

  const [items, setItems] = useState<ExploreItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [radiusM, setRadiusM] = useState(1500);
  const [visitedStopIds, setVisitedStopIds] = useState<string[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [nudges, setNudges] = useState<Nudge[]>([]);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  // Mutable working state kept off the render path.
  const trail = useRef<GeoPosition[]>([]);
  const pushedCount = useRef(0);
  const overrides = useRef<Record<string, boolean>>({});
  const departures = useRef<Record<string, string>>({});
  const lastFetchPos = useRef<{ lat: number; lng: number } | null>(null);
  const positionRef = useRef<GeoPosition | null>(null);
  const itemsRef = useRef<ExploreItem[]>([]);
  const planRef = useRef(plan);
  const interestsRef = useRef(interests);

  useEffect(() => { planRef.current = plan; }, [plan]);
  useEffect(() => { interestsRef.current = interests; }, [interests]);
  useEffect(() => { itemsRef.current = items; }, [items]);

  const fetchNearby = useCallback(async (pos: GeoPosition): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/trips/explore/nearby", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: pos.lat,
          lng: pos.lng,
          radiusM,
          interests: interestsRef.current,
          plannedStops: toPlannedRefs(planRef.current),
          visitedStopIds
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Nearby search failed.");
      setItems(data.items ?? []);
      lastFetchPos.current = { lat: pos.lat, lng: pos.lng };
      setLastUpdated(Date.now());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, [radiusM, visitedStopIds]);

  /** Draft trips have no server record — derive visits + nudges in the browser. */
  const recomputeLocal = useCallback((): void => {
    const targets = planTargets(planRef.current);
    const inferred = inferVisits(targets, trail.current.map(toTrailPoint));
    const computed = attachDepartures(applyVisitOverrides(inferred, overrides.current, targets), departures.current);
    const visitedIds = computed.map((visit) => visit.stopId);
    setVisits(computed);
    setVisitedStopIds(visitedIds);
    setNudges(buildNudges({
      plan: planRef.current,
      visitedStopIds: visitedIds,
      now: new Date(),
      position: positionRef.current ?? undefined,
      nearbyFood: foodSuggestions(itemsRef.current)
    }));
  }, []);

  const pushProgress = useCallback(async (): Promise<void> => {
    if (!isServerTrip) {
      recomputeLocal();
      return;
    }
    const delta = trail.current.slice(pushedCount.current);
    if (delta.length === 0 && visitedStopIds.length > 0) return;
    try {
      const response = await fetch(`/api/collaboration/trips/${tripId}/progress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ points: delta.map(toTrailPoint) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save progress.");
      pushedCount.current = trail.current.length;
      setVisits(data.visits ?? []);
      setVisitedStopIds(data.visitedStopIds ?? []);
      setNudges(data.nudges ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }, [isServerTrip, tripId, visitedStopIds, recomputeLocal]);

  // New fix: record the trail and refetch nearby once we've moved enough.
  useEffect(() => {
    const pos = geo.position;
    if (!pos) return;
    positionRef.current = pos;
    trail.current = [...trail.current, pos].slice(-MAX_CLIENT_TRAIL);
    const moved = lastFetchPos.current ? haversineMeters(pos, lastFetchPos.current) : Infinity;
    if (moved > REFETCH_METERS) void fetchNearby(pos);
  }, [geo.position, fetchNearby]);

  // Flush progress on a timer while tracking.
  useEffect(() => {
    if (geo.status !== "watching") return;
    const id = setInterval(() => void pushProgress(), PROGRESS_INTERVAL_MS);
    return () => clearInterval(id);
  }, [geo.status, pushProgress]);

  // Load any previously-saved progress for server trips when tracking begins.
  useEffect(() => {
    if (!isServerTrip || geo.status !== "watching") return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/collaboration/trips/${tripId}/progress`);
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled) return;
        setVisits(data.visits ?? []);
        setVisitedStopIds(data.visitedStopIds ?? []);
        setNudges(data.nudges ?? []);
      } catch {
        // Best effort — tracking still works without the prior trail.
      }
    })();
    return () => { cancelled = true; };
  }, [isServerTrip, geo.status, tripId]);

  const refresh = useCallback(() => {
    if (positionRef.current) void fetchNearby(positionRef.current);
  }, [fetchNearby]);

  const markVisited = useCallback((stopId: string, visited: boolean): void => {
    if (isServerTrip) {
      void (async () => {
        try {
          const response = await fetch(`/api/collaboration/trips/${tripId}/progress`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stopId, visited })
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error ?? "Could not update visit.");
          setVisits(data.visits ?? []);
          setVisitedStopIds(data.visitedStopIds ?? []);
          setNudges(data.nudges ?? []);
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      })();
      return;
    }
    overrides.current = { ...overrides.current, [stopId]: visited };
    if (!visited) delete departures.current[stopId];
    recomputeLocal();
  }, [isServerTrip, tripId, recomputeLocal]);

  const departNow = useCallback((stopId: string): void => {
    const departedAt = new Date().toISOString();
    if (isServerTrip) {
      void (async () => {
        try {
          const response = await fetch(`/api/collaboration/trips/${tripId}/progress`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ stopId, departedAt })
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error ?? "Could not record departure.");
          setVisits(data.visits ?? []);
          setVisitedStopIds(data.visitedStopIds ?? []);
          setNudges(data.nudges ?? []);
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      })();
      return;
    }
    overrides.current = { ...overrides.current, [stopId]: true };
    departures.current = { ...departures.current, [stopId]: departedAt };
    recomputeLocal();
  }, [isServerTrip, tripId, recomputeLocal]);

  return useMemo(
    () => ({
      position: geo.position,
      geoStatus: geo.status,
      geoError: geo.error,
      startTracking: geo.start,
      stopTracking: geo.stop,
      items,
      loading,
      error,
      radiusM,
      setRadiusM,
      visitedStopIds,
      visits,
      nudges,
      lastUpdated,
      refresh,
      markVisited,
      departNow
    }),
    [geo.position, geo.status, geo.error, geo.start, geo.stop, items, loading, error, radiusM, visitedStopIds, visits, nudges, lastUpdated, refresh, markVisited, departNow]
  );
}
