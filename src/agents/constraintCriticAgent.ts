import { ItineraryDay, Warning } from "../domain/schemas";

export class ConstraintCriticAgent {
  public reviewDays(days: ItineraryDay[], pace: string): { days: ItineraryDay[]; globalWarnings: Warning[] } {
    const globalWarnings: Warning[] = [];
    const reviewedDays = days.map((day) => {
      const warnings = [...day.warnings];
      const total = day.totalActivityMinutes + day.totalTransitMinutes;
      const threshold = pace === "intense" ? 620 : pace === "relaxed" ? 420 : 520;
      if (total > threshold) {
        warnings.push({ severity: "critical", code: "OVERPACKED_DAY", message: `Day ${day.dayNumber} exceeds realistic load (${total} min).`, suggestedFix: "Remove one stop or shorten durations." });
      }
      if (!day.meals?.length) {
        warnings.push({ severity: "info", code: "MISSING_MEALS", message: "No meal windows defined.", suggestedFix: "Add lunch/dinner blocks." });
      }
      return { ...day, warnings };
    });
    if (reviewedDays.some((d) => d.warnings.some((w) => w.severity === "critical"))) {
      globalWarnings.push({ severity: "warning", code: "FEASIBILITY_RISK", message: "One or more days may be infeasible.", suggestedFix: "Run lighter-day alternatives." });
    }
    return { days: reviewedDays, globalWarnings };
  }
}
