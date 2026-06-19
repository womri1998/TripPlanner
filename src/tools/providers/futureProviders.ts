import { IPlaceProvider, IRoutesProvider, Result, EnrichedPlace, PlaceCandidate, TravelRoute } from "./types";

export class FutureMapboxProvider implements IPlaceProvider, IRoutesProvider {
  public async enrichPlace(...args: [string, PlaceCandidate, number]): Promise<Result<EnrichedPlace>> {
    void args;
    return { ok: false, error: { code: "API_FAILURE", message: "FutureMapboxProvider is not implemented yet.", retryable: false } };
  }

  public async estimateRoute(...args: [{ lat: number; lng: number } | undefined, { lat: number; lng: number } | undefined, string, string, string]): Promise<Result<TravelRoute>> {
    void args;
    return { ok: false, error: { code: "API_FAILURE", message: "FutureMapboxProvider is not implemented yet.", retryable: false } };
  }
}

export class FutureWebSearchProvider implements IPlaceProvider {
  public async enrichPlace(...args: [string, PlaceCandidate, number]): Promise<Result<EnrichedPlace>> {
    void args;
    return { ok: false, error: { code: "API_FAILURE", message: "FutureWebSearchProvider is not implemented yet.", retryable: false } };
  }
}
