import { ProviderError } from "@tripplanner/core/providerSchemas";
import { NearbyPlace } from "@tripplanner/core/explore";
import { DayWeather, PlannerStopDraft, Stop, TravelMode } from "@tripplanner/core/schemas";

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: ProviderError };

export type PlaceCandidate = PlannerStopDraft;

export type EnrichedPlace = Omit<Stop, "id"> & {
  sourceLabel: string;
};

export type TravelRoute = {
  durationMinutes: number;
  distanceKm?: number;
  encodedPolyline?: string;
  googleMapsUrl?: string;
};

/** A location-anchored search for nearby points of interest (Explore page). */
export type NearbyQuery = {
  center: { lat: number; lng: number };
  radiusM: number;
  /** Google place types to bias toward; omit for an unfiltered search. */
  includedTypes?: string[];
  rankBy?: "distance" | "popularity";
  limit?: number;
};

/** One destination in a one-origin-to-many travel matrix request. */
export type MatrixDestination = { id: string; lat: number; lng: number };

/** Travel from the shared origin to a single destination, by one mode. */
export type MatrixLeg = {
  id: string;
  mode: TravelMode;
  durationMinutes: number;
  distanceKm?: number;
  status: "available" | "unavailable";
};

export interface IPlaceProvider {
  enrichPlace(destination: string, place: PlaceCandidate, index: number): Promise<Result<EnrichedPlace>>;
  /** Optional: discover nearby places around a coordinate (Explore page). */
  searchNearby?(query: NearbyQuery): Promise<Result<NearbyPlace[]>>;
}

export interface IRoutesProvider {
  estimateRoute(
    origin: { lat: number; lng: number } | undefined,
    destination: { lat: number; lng: number } | undefined,
    mode: TravelMode,
    originName: string,
    destinationName: string
  ): Promise<Result<TravelRoute>>;
  /** Optional: travel time/distance from one origin to many destinations, by mode. */
  estimateMatrix?(
    origin: { lat: number; lng: number },
    destinations: MatrixDestination[],
    mode: TravelMode
  ): Promise<Result<MatrixLeg[]>>;
}

export interface ITravelDataProvider {
  placeProvider: IPlaceProvider;
  routesProvider: IRoutesProvider;
  providerName: "mock" | "google";
}

export interface IWeatherProvider {
  providerName: "mock" | "open-meteo";
  /**
   * Weather at a coordinate on a date. Returns a real forecast when the date is
   * inside the forecast horizon, otherwise climate normals for that calendar
   * month (flagged via `DayWeather.source`).
   */
  forecast(at: { lat: number; lng: number }, isoDate: string): Promise<Result<DayWeather>>;
}
