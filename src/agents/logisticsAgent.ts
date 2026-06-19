import { ItineraryDay, Warning } from "../domain/schemas";
import { IRoutesProvider } from "../tools/providers/types";
import { estimateTransitMinutes } from "../tools/mockRouting";
import { ItineraryConstraintEngine } from "../domain/constraintEngine";

export class LogisticsAgent {
  private engine = new ItineraryConstraintEngine();

  public constructor(private readonly routesProvider: IRoutesProvider) {}

  public async apply(days: ItineraryDay[], transportation: string, pace: "relaxed" | "balanced" | "intense" = "balanced"): Promise<ItineraryDay[]> {
    const output: ItineraryDay[] = [];
    for (const day of days) {
      const warnings: Warning[] = [...day.warnings];
      let totalTransitMinutes = 0;

      for (let i = 1; i < day.stops.length; i += 1) {
        const from = day.stops[i - 1];
        const to = day.stops[i];
        const result = await this.routesProvider.estimateRoute(from.coordinates, to.coordinates, transportation, from.name, to.name);
        if (result.ok) {
          totalTransitMinutes += result.data.durationMinutes;
        } else {
          totalTransitMinutes += estimateTransitMinutes(i - 1, i, transportation);
          warnings.push({ severity: "warning", code: result.error.code, message: result.error.message, suggestedFix: "Using fallback estimate; verify route manually." });
        }
      }

      const dayWithTransit = { ...day, totalTransitMinutes };
      const evalResult = this.engine.evaluateDay(dayWithTransit, pace);
      output.push({
        ...dayWithTransit,
        totalActivityMinutes: evalResult.totalActivityMinutes,
        warnings: [...warnings, ...evalResult.warnings]
      });
    }
    return output;
  }
}
