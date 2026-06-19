import { estimateTransitMinutes } from "@/src/tools/mockRouting";
import { getDestinationCenter, offsetPoint } from "@/src/tools/mockData";
import { EnrichedPlace, IPlaceProvider, IRoutesProvider, ITravelDataProvider, PlaceCandidate, Result, TravelRoute } from "./types";

class MockPlacesProvider implements IPlaceProvider {
  public async enrichPlace(destination: string, place: PlaceCandidate, index: number): Promise<Result<EnrichedPlace>> {
    const center = getDestinationCenter(destination);
    return {
      ok: true,
      data: {
        ...place,
        coordinates: offsetPoint(center.lat, center.lng, index + 1),
        sourceLabel: "Mock source"
      }
    };
  }
}

class MockRoutesProvider implements IRoutesProvider {
  public async estimateRoute(origin: { lat: number; lng: number } | undefined, destination: { lat: number; lng: number } | undefined, mode: string): Promise<Result<TravelRoute>> {
    if (!origin || !destination) {
      return { ok: false, error: { code: "ROUTE_UNAVAILABLE", message: "Origin/destination coordinates missing in mock mode.", retryable: false } };
    }
    return { ok: true, data: { durationMinutes: estimateTransitMinutes(1, 2, mode) } };
  }
}

export class MockTravelDataProvider implements ITravelDataProvider {
  public readonly providerName = "mock" as const;
  public readonly placeProvider: IPlaceProvider = new MockPlacesProvider();
  public readonly routesProvider: IRoutesProvider = new MockRoutesProvider();
}
