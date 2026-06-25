import { haversineMeters } from "@tripplanner/core/geo";
import {
  ExploreItem,
  ExploreRequest,
  ExploreResult,
  NearbyPlace,
  PlannedStopRef
} from "@tripplanner/core/explore";
import { scorePlace } from "@tripplanner/core/placeScore";
import { TravelMode } from "@tripplanner/core/schemas";
import { ITravelDataProvider, MatrixDestination, MatrixLeg } from "@/src/tools/providers/types";

/**
 * Server-side assembly of an Explore result: live nearby discoveries merged with
 * the trip's unvisited planned stops, each scored and annotated with per-mode
 * travel from the traveller. Pure orchestration over the provider abstraction, so
 * it runs against the mock provider in tests with no API key.
 */

/** Reasonable default mix when the caller doesn't constrain the search. */
const DEFAULT_INCLUDED_TYPES = [
  "tourist_attraction",
  "restaurant",
  "museum",
  "park",
  "cafe",
  "art_gallery",
  "shopping_mall",
  "bar"
];

/** A live place within ~50 m of a planned stop (or sharing its placeId) is the same place. */
const DEDUPE_METERS = 50;

/** computeRouteMatrix tolerates many destinations, but keep the per-refresh cost sane. */
const MAX_DESTINATIONS = 25;

const plannedToPlace = (ref: PlannedStopRef): NearbyPlace => ({
  placeId: ref.placeId,
  name: ref.name,
  category: ref.category,
  activityType: ref.activityType,
  coordinates: ref.coordinates,
  rating: ref.rating,
  userRatingCount: ref.userRatingCount,
  priceLevel: ref.priceLevel,
  costLevel: ref.costLevel,
  estimatedDurationMinutes: ref.estimatedDurationMinutes,
  photos: [],
  googleMapsUri: ref.googleMapsUri
});

type Candidate = {
  id: string;
  place: NearbyPlace;
  source: "live" | "planned";
  stopId?: string;
  dayNumber?: number;
  distanceMeters: number;
};

export const assembleExplore = async (
  provider: ITravelDataProvider,
  request: ExploreRequest
): Promise<ExploreResult> => {
  const origin = { lat: request.lat, lng: request.lng };
  const visited = new Set(request.visitedStopIds);

  // 1. The trip's own unvisited stops that fall inside the search radius.
  const plannedCandidates: Candidate[] = request.plannedStops
    .filter((stop) => !visited.has(stop.stopId))
    .map((stop) => ({
      id: stop.stopId,
      place: plannedToPlace(stop),
      source: "planned" as const,
      stopId: stop.stopId,
      dayNumber: stop.dayNumber,
      distanceMeters: haversineMeters(origin, stop.coordinates)
    }))
    .filter((candidate) => candidate.distanceMeters <= request.radiusM);

  // 2. Live discoveries near the traveller.
  let livePlaces: NearbyPlace[] = [];
  if (provider.placeProvider.searchNearby) {
    const result = await provider.placeProvider.searchNearby({
      center: origin,
      radiusM: request.radiusM,
      includedTypes: request.includedTypes.length ? request.includedTypes : DEFAULT_INCLUDED_TYPES,
      rankBy: "distance",
      limit: request.limit
    });
    if (result.ok) livePlaces = result.data;
  }

  const isDuplicate = (place: NearbyPlace): boolean =>
    plannedCandidates.some((candidate) =>
      (place.placeId && candidate.place.placeId && place.placeId === candidate.place.placeId) ||
      haversineMeters(place.coordinates, candidate.place.coordinates) < DEDUPE_METERS
    );

  const liveCandidates: Candidate[] = livePlaces
    .filter((place) => !isDuplicate(place))
    .map((place, index) => ({
      id: place.placeId ?? `live-${index}`,
      place,
      source: "live" as const,
      distanceMeters: haversineMeters(origin, place.coordinates)
    }));

  // 3. Nearest first, capped before we spend routing quota.
  const candidates = [...plannedCandidates, ...liveCandidates]
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, MAX_DESTINATIONS);

  // 4. Per-mode travel: one matrix call per mode for all candidates.
  const destinations: MatrixDestination[] = candidates.map((candidate) => ({
    id: candidate.id,
    lat: candidate.place.coordinates.lat,
    lng: candidate.place.coordinates.lng
  }));

  const legsByMode = new Map<TravelMode, Map<string, MatrixLeg>>();
  if (provider.routesProvider.estimateMatrix && destinations.length > 0) {
    const estimateMatrix = provider.routesProvider.estimateMatrix.bind(provider.routesProvider);
    await Promise.all(
      request.modes.map(async (mode) => {
        const result = await estimateMatrix(origin, destinations, mode);
        const map = new Map<string, MatrixLeg>();
        if (result.ok) for (const leg of result.data) map.set(leg.id, leg);
        legsByMode.set(mode, map);
      })
    );
  }

  const items: ExploreItem[] = candidates.map((candidate) => ({
    source: candidate.source,
    place: candidate.place,
    travel: request.modes.map((mode) => {
      const leg = legsByMode.get(mode)?.get(candidate.id);
      return leg && leg.status === "available"
        ? { mode, minutes: leg.durationMinutes, km: leg.distanceKm, status: "available" as const }
        : { mode, minutes: 0, status: "unavailable" as const };
    }),
    score: scorePlace(candidate.place, { interests: request.interests }),
    distanceMeters: Math.round(candidate.distanceMeters),
    stopId: candidate.stopId,
    dayNumber: candidate.dayNumber,
    visited: candidate.source === "planned" ? false : undefined
  }));

  return {
    origin,
    radiusM: request.radiusM,
    items,
    generatedAt: new Date().toISOString(),
    provider: provider.providerName
  };
};
