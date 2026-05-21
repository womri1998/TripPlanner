import { ItineraryDay, Warning } from "../domain/schemas";
import { estimateTransitMinutes } from "../tools/mockRouting";

export class LogisticsAgent {
  public apply(days: ItineraryDay[], transportation: string): ItineraryDay[] {
    return days.map((day) => {
      const totalActivityMinutes = day.stops.reduce((sum, stop) => sum + stop.estimatedDurationMinutes, 0);
      const totalTransitMinutes = day.stops.slice(1).reduce((sum, _stop, idx) => sum + estimateTransitMinutes(idx, idx + 1, transportation), 0);
      const warnings: Warning[] = [...day.warnings];
      if (totalTransitMinutes > 120) {
        warnings.push({ severity: "warning", code: "TRANSIT_HEAVY", message: "Transit load is high for this day.", suggestedFix: "Cluster stops by neighborhood." });
      }
      return { ...day, totalActivityMinutes, totalTransitMinutes, warnings };
    });
  }
}
