import { ItineraryDay, RouteSegment, TravelMode, Warning } from "@tripplanner/core/schemas";
import { ItineraryConstraintEngine } from "@tripplanner/core/constraintEngine";
import { IRoutesProvider } from "../tools/providers/types";

const selectMode = (requested: string, preferred: TravelMode | undefined): TravelMode => {
  if (preferred && preferred !== "unknown") return preferred;
  if (requested === "walking" || requested === "public_transport" || requested === "car") return requested;
  return "walking";
};

export class LogisticsAgent {
  private engine = new ItineraryConstraintEngine();

  public constructor(private readonly routesProvider: IRoutesProvider) {}

  public async apply(days: ItineraryDay[], transportation: string, pace: "relaxed" | "balanced" | "intense" = "balanced"): Promise<ItineraryDay[]> {
    const output: ItineraryDay[] = [];
    for (const day of days) {
      const warnings: Warning[] = [...day.warnings];
      const routeSegments: RouteSegment[] = [];
      let totalTransitMinutes = 0;

      for (let index = 1; index < day.stops.length; index += 1) {
        const from = day.stops[index - 1];
        const to = day.stops[index];
        const mode = selectMode(transportation, to.travelModeFromPrevious);
        const result = await this.routesProvider.estimateRoute(from.coordinates, to.coordinates, mode, from.name, to.name);
        if (result.ok) {
          totalTransitMinutes += result.data.durationMinutes;
          routeSegments.push({
            id: `${day.dayNumber}-${from.id}-${to.id}`,
            dayNumber: day.dayNumber,
            originStopId: from.id,
            destinationStopId: to.id,
            mode,
            durationMinutes: result.data.durationMinutes,
            distanceKm: result.data.distanceKm,
            encodedPolyline: result.data.encodedPolyline,
            googleMapsUrl: result.data.googleMapsUrl,
            status: "available"
          });
          continue;
        }

        const warning: Warning = {
          severity: result.error.code === "MISSING_API_KEY" ? "critical" : "warning",
          code: result.error.code,
          message: `${from.name} → ${to.name}: ${result.error.message}`,
          suggestedFix: result.error.code === "MISSING_API_KEY"
            ? "Configure GOOGLE_MAPS_SERVER_API_KEY and enable Routes API."
            : "Open the segment in Google Maps or choose another transport mode."
        };
        warnings.push(warning);
        routeSegments.push({
          id: `${day.dayNumber}-${from.id}-${to.id}`,
          dayNumber: day.dayNumber,
          originStopId: from.id,
          destinationStopId: to.id,
          mode,
          durationMinutes: 0,
          status: "unavailable",
          warning
        });
      }

      const dayWithTransit = { ...day, routeSegments, totalTransitMinutes };
      const evaluation = this.engine.evaluateDay(dayWithTransit, pace);
      output.push({
        ...dayWithTransit,
        totalActivityMinutes: evaluation.totalActivityMinutes,
        warnings: [...warnings, ...evaluation.warnings]
      });
    }
    return output;
  }
}
