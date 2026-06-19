import { EnrichedPlace, IPlaceProvider, IRoutesProvider, ITravelDataProvider, PlaceCandidate, Result, TravelRoute } from "./types";

class GooglePlacesProvider implements IPlaceProvider {
  public constructor(private readonly apiKey: string | undefined) {}

  public async enrichPlace(destination: string, place: PlaceCandidate): Promise<Result<EnrichedPlace>> {
    if (!this.apiKey) {
      return { ok: false, error: { code: "MISSING_API_KEY", message: "GOOGLE_MAPS_API_KEY is not configured.", retryable: false } };
    }
    const url = new URL("https://maps.googleapis.com/maps/api/place/findplacefromtext/json");
    url.searchParams.set("input", `${place.query} in ${destination}`);
    url.searchParams.set("inputtype", "textquery");
    url.searchParams.set("fields", "name,geometry,types");
    url.searchParams.set("key", this.apiKey);

    try {
      const response = await fetch(url);
      const data = await response.json() as { status?: string; candidates?: Array<{ name?: string; geometry?: { location?: { lat?: number; lng?: number } }; types?: string[] }> };
      if (data.status && data.status !== "OK" && data.status !== "ZERO_RESULTS") {
        return { ok: false, error: { code: "API_FAILURE", message: `Google Places error: ${data.status}`, retryable: true } };
      }
      if (!data.candidates || data.candidates.length === 0) {
        return { ok: false, error: { code: "NO_PLACE_FOUND", message: `No place found for ${place.query}.`, retryable: false } };
      }
      if (data.candidates.length > 1) {
        return { ok: false, error: { code: "AMBIGUOUS_PLACE_RESULT", message: `Multiple places found for ${place.query}.`, retryable: false } };
      }
      const candidate = data.candidates[0];
      return {
        ok: true,
        data: {
          ...place,
          name: candidate.name ?? place.name,
          coordinates: candidate.geometry?.location?.lat && candidate.geometry?.location?.lng ? {
            lat: candidate.geometry.location.lat,
            lng: candidate.geometry.location.lng
          } : undefined,
          sourceLabel: "Google Places"
        }
      };
    } catch (error) {
      return { ok: false, error: { code: "API_FAILURE", message: "Google Places request failed.", retryable: true, details: String(error) } };
    }
  }
}

class GoogleRoutesProvider implements IRoutesProvider {
  public constructor(private readonly apiKey: string | undefined) {}

  public async estimateRoute(origin: { lat: number; lng: number } | undefined, destination: { lat: number; lng: number } | undefined, mode: string): Promise<Result<TravelRoute>> {
    if (!this.apiKey) {
      return { ok: false, error: { code: "MISSING_API_KEY", message: "GOOGLE_MAPS_API_KEY is not configured.", retryable: false } };
    }
    if (!origin || !destination) {
      return { ok: false, error: { code: "ROUTE_UNAVAILABLE", message: "Cannot compute route without coordinates.", retryable: false } };
    }
    try {
      const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": "routes.duration,routes.distanceMeters"
        },
        body: JSON.stringify({
          origin: { location: { latLng: origin } },
          destination: { location: { latLng: destination } },
          travelMode: mode === "walking" ? "WALK" : mode === "car" ? "DRIVE" : "TRAVEL_MODE_UNSPECIFIED"
        })
      });
      const data = await response.json() as { routes?: Array<{ duration?: string; distanceMeters?: number }>; error?: { message?: string } };
      if (!response.ok || data.error) {
        return { ok: false, error: { code: "API_FAILURE", message: data.error?.message ?? "Google Routes API failure.", retryable: true } };
      }
      const route = data.routes?.[0];
      if (!route?.duration) {
        return { ok: false, error: { code: "ROUTE_UNAVAILABLE", message: "No route returned by Google Routes.", retryable: false } };
      }
      const seconds = Number(route.duration.replace("s", ""));
      return { ok: true, data: { durationMinutes: Math.max(1, Math.round(seconds / 60)), distanceKm: route.distanceMeters ? route.distanceMeters / 1000 : undefined } };
    } catch (error) {
      return { ok: false, error: { code: "API_FAILURE", message: "Google Routes request failed.", retryable: true, details: String(error) } };
    }
  }
}

export class GoogleTravelDataProvider implements ITravelDataProvider {
  public readonly providerName = "google" as const;
  public readonly placeProvider: IPlaceProvider;
  public readonly routesProvider: IRoutesProvider;

  public constructor(apiKey: string | undefined) {
    this.placeProvider = new GooglePlacesProvider(apiKey);
    this.routesProvider = new GoogleRoutesProvider(apiKey);
  }
}
