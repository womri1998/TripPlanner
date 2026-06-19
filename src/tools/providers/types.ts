import { ProviderError } from "@/src/domain/providerSchemas";

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: ProviderError };

export type PlaceCandidate = {
  query: string;
  name: string;
  category: string;
  description: string;
  estimatedDurationMinutes: number;
  costLevel: "free" | "low" | "medium" | "high" | "unknown";
};

export type EnrichedPlace = PlaceCandidate & {
  coordinates?: { lat: number; lng: number };
  sourceLabel: string;
};

export type TravelRoute = {
  durationMinutes: number;
  distanceKm?: number;
};

export interface IPlaceProvider {
  enrichPlace(destination: string, place: PlaceCandidate, index: number): Promise<Result<EnrichedPlace>>;
}

export interface IRoutesProvider {
  estimateRoute(
    origin: { lat: number; lng: number } | undefined,
    destination: { lat: number; lng: number } | undefined,
    mode: string,
    originName: string,
    destinationName: string
  ): Promise<Result<TravelRoute>>;
}

export interface ITravelDataProvider {
  placeProvider: IPlaceProvider;
  routesProvider: IRoutesProvider;
  providerName: "mock" | "google";
}
