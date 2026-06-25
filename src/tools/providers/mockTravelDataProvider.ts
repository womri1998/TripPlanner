import { estimateTransitMinutes } from "@/src/tools/mockRouting";
import { getDestinationCenter, offsetPoint } from "@/src/tools/mockData";
import { TravelMode } from "@tripplanner/core/schemas";
import { NearbyPlace } from "@tripplanner/core/explore";
import { haversineMeters } from "@tripplanner/core/geo";
import { buildGoogleMapsDirectionsUrl, encodePolyline } from "../polyline";
import {
  EnrichedPlace,
  IPlaceProvider,
  IRoutesProvider,
  ITravelDataProvider,
  MatrixDestination,
  MatrixLeg,
  NearbyQuery,
  PlaceCandidate,
  Result,
  TravelRoute
} from "./types";

/** Deterministic nearby fixtures so Explore works offline / in tests. */
const MOCK_NEARBY: Array<{ name: string; category: string; priceLevel: string; rating: number }> = [
  { name: "Skyline Viewpoint", category: "Observation deck", priceLevel: "PRICE_LEVEL_INEXPENSIVE", rating: 4.6 },
  { name: "Old Town Museum", category: "Museum", priceLevel: "PRICE_LEVEL_MODERATE", rating: 4.4 },
  { name: "Riverside Ramen", category: "Ramen restaurant", priceLevel: "PRICE_LEVEL_INEXPENSIVE", rating: 4.5 },
  { name: "Central Park", category: "Park", priceLevel: "PRICE_LEVEL_FREE", rating: 4.7 },
  { name: "Night Market", category: "Market", priceLevel: "PRICE_LEVEL_INEXPENSIVE", rating: 4.3 },
  { name: "Craft Cocktail Bar", category: "Cocktail bar", priceLevel: "PRICE_LEVEL_EXPENSIVE", rating: 4.2 }
];

/** Rough per-mode speeds (km/h) for deterministic mock travel times. */
const MOCK_SPEED_KMH: Record<TravelMode, number> = { walking: 4.8, bicycling: 15, car: 30, public_transport: 20, unknown: 18 };

class MockPlacesProvider implements IPlaceProvider {
  public async enrichPlace(destination: string, candidate: PlaceCandidate, index: number): Promise<Result<EnrichedPlace>> {
    const center = getDestinationCenter(destination);
    const coordinates = offsetPoint(center.lat, center.lng, index + 1);
    return {
      ok: true,
      data: {
        placeId: `mock-${destination.toLowerCase()}-${index}`,
        searchQuery: candidate.searchQuery,
        name: candidate.suggestedName,
        category: candidate.category,
        description: candidate.description,
        reason: candidate.reason,
        coordinates,
        formattedAddress: `${index + 1} Demo Street, ${destination}`,
        rating: 4.2 + (index % 4) * 0.1,
        userRatingCount: 120 + index * 43,
        priceLevel: candidate.costLevel,
        websiteUri: "https://example.com",
        googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(candidate.suggestedName)}`,
        currentOpeningHours: { openNow: true, weekdayDescriptions: ["Monday–Sunday: 09:00–20:00"] },
        editorialSummary: "Offline demonstration place data.",
        generativeSummary: "A representative local stop for testing the complete planner experience.",
        reviews: [{ authorName: "Demo traveler", rating: 5, text: "Useful mock review for local development." }],
        photos: [],
        estimatedDurationMinutes: candidate.estimatedDurationMinutes,
        costLevel: candidate.costLevel,
        startTime: candidate.startTime,
        endTime: candidate.endTime,
        travelModeFromPrevious: candidate.travelModeFromPrevious,
        sourceRefs: [{ label: "Explicit mock provider", type: "mock" }],
        warnings: [],
        sourceLabel: "Explicit mock provider"
      }
    };
  }

  public async searchNearby(query: NearbyQuery): Promise<Result<NearbyPlace[]>> {
    const limit = Math.min(query.limit ?? MOCK_NEARBY.length, MOCK_NEARBY.length);
    const places = MOCK_NEARBY.slice(0, limit).map((entry, index): NearbyPlace => ({
      placeId: `mock-nearby-${index}`,
      name: entry.name,
      category: entry.category,
      coordinates: offsetPoint(query.center.lat, query.center.lng, index + 1),
      formattedAddress: `${index + 1} Demo Street`,
      rating: entry.rating,
      userRatingCount: 300 + index * 120,
      priceLevel: entry.priceLevel,
      photos: [],
      googleMapsUri: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(entry.name)}`,
      editorialSummary: "Offline demonstration place near you."
    }));
    return { ok: true, data: places };
  }
}

class MockRoutesProvider implements IRoutesProvider {
  public async estimateRoute(
    origin: { lat: number; lng: number } | undefined,
    destination: { lat: number; lng: number } | undefined,
    mode: TravelMode
  ): Promise<Result<TravelRoute>> {
    if (!origin || !destination) {
      return { ok: false, error: { code: "ROUTE_UNAVAILABLE", message: "Origin/destination coordinates missing in mock mode.", retryable: false } };
    }
    return {
      ok: true,
      data: {
        durationMinutes: estimateTransitMinutes(1, 2, mode),
        distanceKm: 1.4,
        encodedPolyline: encodePolyline([origin, destination]),
        googleMapsUrl: buildGoogleMapsDirectionsUrl(origin, destination, mode)
      }
    };
  }

  public async estimateMatrix(
    origin: { lat: number; lng: number },
    destinations: MatrixDestination[],
    mode: TravelMode
  ): Promise<Result<MatrixLeg[]>> {
    const speed = MOCK_SPEED_KMH[mode] ?? MOCK_SPEED_KMH.unknown;
    const legs = destinations.map((destination): MatrixLeg => {
      const km = haversineMeters(origin, { lat: destination.lat, lng: destination.lng }) / 1000;
      return {
        id: destination.id,
        mode,
        durationMinutes: Math.max(1, Math.round((km / speed) * 60)),
        distanceKm: Math.round(km * 100) / 100,
        status: "available"
      };
    });
    return { ok: true, data: legs };
  }
}

export class MockTravelDataProvider implements ITravelDataProvider {
  public readonly providerName = "mock" as const;
  public readonly placeProvider: IPlaceProvider = new MockPlacesProvider();
  public readonly routesProvider: IRoutesProvider = new MockRoutesProvider();
}
