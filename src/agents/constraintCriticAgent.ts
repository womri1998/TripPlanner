import { ItineraryDay, Warning } from "../domain/schemas";
import { ItineraryConstraintEngine } from "../domain/constraintEngine";

export class ConstraintCriticAgent {
  private engine = new ItineraryConstraintEngine();

  public reviewDays(days: ItineraryDay[], pace: "relaxed" | "balanced" | "intense"): { days: ItineraryDay[]; globalWarnings: Warning[] } {
    const globalWarnings: Warning[] = [];
    const reviewedDays = days.map((day) => {
      const evalResult = this.engine.evaluateDay(day, pace);
      return {
        ...day,
        totalActivityMinutes: evalResult.totalActivityMinutes,
        totalTransitMinutes: evalResult.totalTransitMinutes,
        warnings: [...day.warnings, ...evalResult.warnings]
      };
    });

    if (reviewedDays.some((d) => d.warnings.some((w) => w.severity === "critical"))) {
      globalWarnings.push({ severity: "warning", code: "FEASIBILITY_RISK", message: "One or more days may be infeasible.", suggestedFix: "Run lighter-day alternatives." });
    }
    return { days: reviewedDays, globalWarnings };
  }
}
