import { TravelMode } from "@tripplanner/core/schemas";
import { NearbyPlace } from "@tripplanner/core/explore";
import { logError, recordExternalCall } from "@/src/telemetry/recorders";
import { ProviderErrorCode } from "@tripplanner/core/providerSchemas";
import { buildGoogleMapsDirectionsUrl } from "../polyline";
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

type GoogleLocalizedText = { text?: string };
type GoogleOpeningHours = { openNow?: boolean; weekdayDescriptions?: string[] };
type GooglePhoto = {
  name?: string;
  widthPx?: number;
  heightPx?: number;
  authorAttributions?: Array<{ displayName?: string; uri?: string; photoUri?: string }>;
};
type GoogleReview = {
  rating?: number;
  text?: GoogleLocalizedText;
  relativePublishTimeDescription?: string;
  googleMapsUri?: string;
  authorAttribution?: { displayName?: string; uri?: string; photoUri?: string };
};
type GooglePlace = {
  id?: string;
  displayName?: GoogleLocalizedText;
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  primaryType?: string;
  primaryTypeDisplayName?: GoogleLocalizedText;
  googleMapsUri?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  currentOpeningHours?: GoogleOpeningHours;
  regularOpeningHours?: GoogleOpeningHours;
  photos?: GooglePhoto[];
  reviews?: GoogleReview[];
  editorialSummary?: GoogleLocalizedText;
  generativeSummary?: { overview?: GoogleLocalizedText } & GoogleLocalizedText;
};

const searchFieldMask = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.primaryType",
  "places.primaryTypeDisplayName",
  "places.googleMapsUri"
].join(",");

export const googlePlaceDetailsFieldMask = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "primaryType",
  "primaryTypeDisplayName",
  "googleMapsUri",
  "websiteUri",
  "rating",
  "userRatingCount",
  "priceLevel",
  "currentOpeningHours",
  "regularOpeningHours",
  "photos",
  "reviews",
  "editorialSummary",
  "generativeSummary"
].join(",");

const parsePlace = (candidate: PlaceCandidate, place: GooglePlace): EnrichedPlace => ({
  placeId: place.id,
  searchQuery: candidate.searchQuery,
  name: place.displayName?.text ?? candidate.suggestedName,
  category: place.primaryTypeDisplayName?.text ?? place.primaryType ?? candidate.category,
  description: candidate.description,
  reason: candidate.reason,
  coordinates: typeof place.location?.latitude === "number" && typeof place.location.longitude === "number"
    ? { lat: place.location.latitude, lng: place.location.longitude }
    : undefined,
  formattedAddress: place.formattedAddress,
  rating: place.rating,
  userRatingCount: place.userRatingCount,
  priceLevel: place.priceLevel,
  websiteUri: place.websiteUri,
  googleMapsUri: place.googleMapsUri,
  currentOpeningHours: place.currentOpeningHours ? {
    openNow: place.currentOpeningHours.openNow,
    weekdayDescriptions: place.currentOpeningHours.weekdayDescriptions ?? []
  } : undefined,
  regularOpeningHours: place.regularOpeningHours ? {
    openNow: place.regularOpeningHours.openNow,
    weekdayDescriptions: place.regularOpeningHours.weekdayDescriptions ?? []
  } : undefined,
  editorialSummary: place.editorialSummary?.text,
  generativeSummary: place.generativeSummary?.overview?.text ?? place.generativeSummary?.text,
  reviews: (place.reviews ?? []).slice(0, 3).map((review) => ({
    authorName: review.authorAttribution?.displayName,
    authorUri: review.authorAttribution?.uri,
    rating: review.rating,
    text: review.text?.text,
    relativePublishTimeDescription: review.relativePublishTimeDescription,
    googleMapsUri: review.googleMapsUri
  })),
  photos: (place.photos ?? []).filter((photo): photo is GooglePhoto & { name: string } => Boolean(photo.name)).slice(0, 3).map((photo) => ({
    name: photo.name,
    widthPx: photo.widthPx,
    heightPx: photo.heightPx,
    authorAttributions: photo.authorAttributions ?? []
  })),
  estimatedDurationMinutes: candidate.estimatedDurationMinutes,
  costLevel: candidate.costLevel,
  startTime: candidate.startTime,
  endTime: candidate.endTime,
  travelModeFromPrevious: candidate.travelModeFromPrevious,
  sourceRefs: [{ label: "Google Places", url: place.googleMapsUri, type: "places_api" }],
  warnings: [],
  sourceLabel: "Google Places"
});

const nearbyFieldMask = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.primaryType",
  "places.primaryTypeDisplayName",
  "places.googleMapsUri",
  "places.websiteUri",
  "places.rating",
  "places.userRatingCount",
  "places.priceLevel",
  "places.photos",
  "places.editorialSummary"
].join(",");

/** Map our travel mode onto the Routes API enum. */
const toGoogleTravelMode = (mode: TravelMode): "DRIVE" | "TRANSIT" | "BICYCLE" | "WALK" =>
  mode === "car" ? "DRIVE" : mode === "public_transport" ? "TRANSIT" : mode === "bicycling" ? "BICYCLE" : "WALK";

/**
 * Surface a genuine Google API fault (key missing, REQUEST_DENIED, quota,
 * network) into the error log with the upstream detail. Per-request dedupe keeps
 * a fully-down API to one entry per planning request rather than one per stop.
 * "No match"/"no route" outcomes are expected and intentionally NOT logged here.
 */
const logGoogleFailure = (
  system: "google_places" | "google_routes",
  operation: string,
  code: Extract<ProviderErrorCode, "API_FAILURE" | "MISSING_API_KEY">,
  detail: string | undefined
): void => {
  logError({
    code,
    status: code === "MISSING_API_KEY" ? 503 : 502,
    level: "warning",
    message: `${system}.${operation} ${code === "MISSING_API_KEY" ? "skipped — GOOGLE_MAPS_SERVER_API_KEY not configured" : `failed: ${detail ?? "unknown error"}`}`,
    details: code === "MISSING_API_KEY" ? "GOOGLE_MAPS_SERVER_API_KEY" : detail,
    context: { system, operation }
  });
};

/** Parse a nearby-search result into the trimmed Explore place shape. */
const parseNearbyPlace = (place: GooglePlace): NearbyPlace | null => {
  if (typeof place.location?.latitude !== "number" || typeof place.location.longitude !== "number") return null;
  return {
    placeId: place.id,
    name: place.displayName?.text ?? "Unknown place",
    category: place.primaryTypeDisplayName?.text ?? place.primaryType ?? "",
    coordinates: { lat: place.location.latitude, lng: place.location.longitude },
    formattedAddress: place.formattedAddress,
    rating: place.rating,
    userRatingCount: place.userRatingCount,
    priceLevel: place.priceLevel,
    photos: (place.photos ?? [])
      .filter((photo): photo is GooglePhoto & { name: string } => Boolean(photo.name))
      .slice(0, 3)
      .map((photo) => ({
        name: photo.name,
        widthPx: photo.widthPx,
        heightPx: photo.heightPx,
        authorAttributions: photo.authorAttributions ?? []
      })),
    googleMapsUri: place.googleMapsUri,
    websiteUri: place.websiteUri,
    editorialSummary: place.editorialSummary?.text
  };
};

export class GooglePlacesProvider implements IPlaceProvider {
  public constructor(private readonly apiKey: string | undefined) {}

  public async searchNearby(query: NearbyQuery): Promise<Result<NearbyPlace[]>> {
    if (!this.apiKey) {
      return { ok: false, error: { code: "MISSING_API_KEY", message: "GOOGLE_MAPS_SERVER_API_KEY is not configured.", retryable: false } };
    }
    const start = Date.now();
    try {
      const response = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": nearbyFieldMask
        },
        body: JSON.stringify({
          includedTypes: query.includedTypes?.length ? query.includedTypes : undefined,
          maxResultCount: Math.min(20, query.limit ?? 12),
          rankPreference: query.rankBy === "popularity" ? "POPULARITY" : "DISTANCE",
          locationRestriction: {
            circle: {
              center: { latitude: query.center.lat, longitude: query.center.lng },
              radius: query.radiusM
            }
          },
          languageCode: "en"
        })
      });
      const data = (await response.json()) as { places?: GooglePlace[]; error?: { message?: string } };
      recordExternalCall({
        system: "google_places",
        operation: "searchNearby",
        durationMs: Date.now() - start,
        success: response.ok && !data.error,
        statusCode: response.status
      });
      if (!response.ok || data.error) {
        return { ok: false, error: { code: "API_FAILURE", message: data.error?.message ?? "Google Nearby search failed.", retryable: true } };
      }
      const places = (data.places ?? [])
        .map(parseNearbyPlace)
        .filter((place): place is NearbyPlace => place !== null);
      return { ok: true, data: places };
    } catch (error) {
      recordExternalCall({ system: "google_places", operation: "searchNearby", durationMs: Date.now() - start, success: false, errorCode: "API_FAILURE" });
      return { ok: false, error: { code: "API_FAILURE", message: "Google Nearby search request failed.", retryable: true, details: String(error) } };
    }
  }

  public async enrichPlace(destination: string, candidate: PlaceCandidate): Promise<Result<EnrichedPlace>> {
    if (!this.apiKey) {
      logGoogleFailure("google_places", "searchText", "MISSING_API_KEY", undefined);
      return { ok: false, error: { code: "MISSING_API_KEY", message: "GOOGLE_MAPS_SERVER_API_KEY is not configured.", retryable: false } };
    }

    const searchStart = Date.now();
    try {
      const searchResponse = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": searchFieldMask
        },
        body: JSON.stringify({
          textQuery: `${candidate.searchQuery} in ${destination}`,
          pageSize: 5,
          languageCode: "en"
        })
      });
      const searchData = await searchResponse.json() as { places?: GooglePlace[]; error?: { message?: string } };
      recordExternalCall({
        system: "google_places",
        operation: "searchText",
        durationMs: Date.now() - searchStart,
        success: searchResponse.ok && !searchData.error,
        statusCode: searchResponse.status
      });
      if (!searchResponse.ok || searchData.error) {
        logGoogleFailure("google_places", "searchText", "API_FAILURE", searchData.error?.message ?? `HTTP ${searchResponse.status}`);
        return { ok: false, error: { code: "API_FAILURE", message: searchData.error?.message ?? "Google Places search failed.", retryable: true } };
      }
      const match = searchData.places?.[0];
      if (!match?.id) {
        return { ok: false, error: { code: "NO_PLACE_FOUND", message: `No verified Google place found for “${candidate.searchQuery}”.`, retryable: false } };
      }

      const detailStart = Date.now();
      const detailResponse = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(match.id)}`, {
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": googlePlaceDetailsFieldMask
        }
      });
      const detail = await detailResponse.json() as GooglePlace & { error?: { message?: string } };
      recordExternalCall({
        system: "google_places",
        operation: "placeDetails",
        durationMs: Date.now() - detailStart,
        success: detailResponse.ok && !detail.error,
        statusCode: detailResponse.status
      });
      if (!detailResponse.ok || detail.error) {
        logGoogleFailure("google_places", "placeDetails", "API_FAILURE", detail.error?.message ?? `HTTP ${detailResponse.status}`);
        return { ok: false, error: { code: "API_FAILURE", message: detail.error?.message ?? "Google Place Details failed.", retryable: true } };
      }
      return { ok: true, data: parsePlace(candidate, { ...match, ...detail }) };
    } catch (error) {
      recordExternalCall({ system: "google_places", operation: "request", durationMs: Date.now() - searchStart, success: false, errorCode: "API_FAILURE" });
      logGoogleFailure("google_places", "request", "API_FAILURE", String(error));
      return { ok: false, error: { code: "API_FAILURE", message: "Google Places request failed.", retryable: true, details: String(error) } };
    }
  }
}

export class GoogleRoutesProvider implements IRoutesProvider {
  public constructor(private readonly apiKey: string | undefined) {}

  public async estimateRoute(
    origin: { lat: number; lng: number } | undefined,
    destination: { lat: number; lng: number } | undefined,
    mode: TravelMode,
    originName: string,
    destinationName: string
  ): Promise<Result<TravelRoute>> {
    void originName;
    void destinationName;
    if (!this.apiKey) {
      logGoogleFailure("google_routes", "computeRoutes", "MISSING_API_KEY", undefined);
      return { ok: false, error: { code: "MISSING_API_KEY", message: "GOOGLE_MAPS_SERVER_API_KEY is not configured.", retryable: false } };
    }
    if (!origin || !destination) {
      return { ok: false, error: { code: "ROUTE_UNAVAILABLE", message: "Cannot compute route without verified coordinates.", retryable: false } };
    }

    const travelMode = toGoogleTravelMode(mode);
    const routeStart = Date.now();
    try {
      const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline"
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
          travelMode,
          polylineQuality: "OVERVIEW",
          polylineEncoding: "ENCODED_POLYLINE",
          ...(travelMode === "DRIVE" ? { routingPreference: "TRAFFIC_UNAWARE" } : {})
        })
      });
      const data = await response.json() as {
        routes?: Array<{ duration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string } }>;
        error?: { message?: string };
      };
      recordExternalCall({
        system: "google_routes",
        operation: "computeRoutes",
        durationMs: Date.now() - routeStart,
        success: response.ok && !data.error,
        statusCode: response.status
      });
      if (!response.ok || data.error) {
        logGoogleFailure("google_routes", "computeRoutes", "API_FAILURE", data.error?.message ?? `HTTP ${response.status}`);
        return { ok: false, error: { code: "API_FAILURE", message: data.error?.message ?? "Google Routes API failed.", retryable: true } };
      }
      const route = data.routes?.[0];
      if (!route?.duration) {
        return { ok: false, error: { code: "ROUTE_UNAVAILABLE", message: "Google returned no route for this segment.", retryable: false } };
      }
      const seconds = Number(route.duration.replace("s", ""));
      return {
        ok: true,
        data: {
          durationMinutes: Math.max(1, Math.round(seconds / 60)),
          distanceKm: typeof route.distanceMeters === "number" ? route.distanceMeters / 1000 : undefined,
          encodedPolyline: route.polyline?.encodedPolyline,
          googleMapsUrl: buildGoogleMapsDirectionsUrl(origin, destination, mode)
        }
      };
    } catch (error) {
      recordExternalCall({ system: "google_routes", operation: "computeRoutes", durationMs: Date.now() - routeStart, success: false, errorCode: "API_FAILURE" });
      logGoogleFailure("google_routes", "computeRoutes", "API_FAILURE", String(error));
      return { ok: false, error: { code: "API_FAILURE", message: "Google Routes request failed.", retryable: true, details: String(error) } };
    }
  }

  public async estimateMatrix(
    origin: { lat: number; lng: number },
    destinations: MatrixDestination[],
    mode: TravelMode
  ): Promise<Result<MatrixLeg[]>> {
    if (!this.apiKey) {
      return { ok: false, error: { code: "MISSING_API_KEY", message: "GOOGLE_MAPS_SERVER_API_KEY is not configured.", retryable: false } };
    }
    if (destinations.length === 0) return { ok: true, data: [] };

    const travelMode = toGoogleTravelMode(mode);
    // computeRouteMatrix does not support TRANSIT, so fan out single routes for it.
    if (travelMode === "TRANSIT") return this.transitMatrix(origin, destinations, mode);

    const start = Date.now();
    try {
      const response = await fetch("https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": "originIndex,destinationIndex,duration,distanceMeters,condition"
        },
        body: JSON.stringify({
          origins: [{ waypoint: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } } }],
          destinations: destinations.map((destination) => ({
            waypoint: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } }
          })),
          travelMode,
          ...(travelMode === "DRIVE" ? { routingPreference: "TRAFFIC_UNAWARE" } : {})
        })
      });
      const data = (await response.json()) as
        | Array<{ destinationIndex?: number; duration?: string; distanceMeters?: number; condition?: string }>
        | { error?: { message?: string } };
      recordExternalCall({
        system: "google_routes",
        operation: "computeRouteMatrix",
        durationMs: Date.now() - start,
        success: response.ok && Array.isArray(data),
        statusCode: response.status
      });
      if (!response.ok || !Array.isArray(data)) {
        const message = !Array.isArray(data) ? data.error?.message : undefined;
        return { ok: false, error: { code: "API_FAILURE", message: message ?? "Google Route Matrix failed.", retryable: true } };
      }
      const legs: MatrixLeg[] = destinations.map((destination) => ({ id: destination.id, mode, durationMinutes: 0, status: "unavailable" }));
      for (const element of data) {
        if (typeof element.destinationIndex !== "number" || !legs[element.destinationIndex]) continue;
        if (element.condition === "ROUTE_EXISTS" && element.duration) {
          legs[element.destinationIndex] = {
            id: destinations[element.destinationIndex].id,
            mode,
            durationMinutes: Math.max(1, Math.round(Number(element.duration.replace("s", "")) / 60)),
            distanceKm: typeof element.distanceMeters === "number" ? element.distanceMeters / 1000 : undefined,
            status: "available"
          };
        }
      }
      return { ok: true, data: legs };
    } catch (error) {
      recordExternalCall({ system: "google_routes", operation: "computeRouteMatrix", durationMs: Date.now() - start, success: false, errorCode: "API_FAILURE" });
      return { ok: false, error: { code: "API_FAILURE", message: "Google Route Matrix request failed.", retryable: true, details: String(error) } };
    }
  }

  /** TRANSIT fallback: one computeRoutes per destination (matrix has no transit). */
  private async transitMatrix(
    origin: { lat: number; lng: number },
    destinations: MatrixDestination[],
    mode: TravelMode
  ): Promise<Result<MatrixLeg[]>> {
    const legs = await Promise.all(
      destinations.map(async (destination): Promise<MatrixLeg> => {
        const route = await this.estimateRoute(origin, { lat: destination.lat, lng: destination.lng }, mode, "", "");
        return route.ok
          ? { id: destination.id, mode, durationMinutes: route.data.durationMinutes, distanceKm: route.data.distanceKm, status: "available" }
          : { id: destination.id, mode, durationMinutes: 0, status: "unavailable" };
      })
    );
    return { ok: true, data: legs };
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
