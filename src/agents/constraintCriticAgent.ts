import { DayWeather, ItineraryDay, Warning } from "@tripplanner/core/schemas";
import { ItineraryConstraintEngine } from "@tripplanner/core/constraintEngine";

export class ConstraintCriticAgent {
  private engine = new ItineraryConstraintEngine();

  public reviewDays(
    days: ItineraryDay[],
    pace: "relaxed" | "balanced" | "intense",
    weatherByDay?: Map<number, DayWeather>
  ): { days: ItineraryDay[]; globalWarnings: Warning[] } {
    const globalWarnings: Warning[] = [];
    const reviewedDays = days.map((day) => {
      const weather = weatherByDay?.get(day.dayNumber);
      const evalResult = this.engine.evaluateDay(day, pace, weather);
      return {
        ...day,
        totalActivityMinutes: evalResult.totalActivityMinutes,
        totalTransitMinutes: evalResult.totalTransitMinutes,
        warnings: [...day.warnings, ...evalResult.warnings],
        weather: weather ?? day.weather,
        weatherSuitability: evalResult.weatherSuitability ?? day.weatherSuitability ?? []
      };
    });

    if (reviewedDays.some((d) => d.warnings.some((w) => w.severity === "critical"))) {
      globalWarnings.push({ severity: "warning", code: "FEASIBILITY_RISK", message: "One or more days may be infeasible.", suggestedFix: "Run lighter-day alternatives." });
    }
    return { days: reviewedDays, globalWarnings };
  }
}
