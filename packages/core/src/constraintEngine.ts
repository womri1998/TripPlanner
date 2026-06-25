import { DayWeather, ItineraryDay, Warning, WeatherSuitability } from "./schemas";
import { assessDayWeather } from "./weather";

export type DayFeasibility = {
  totalActivityMinutes: number;
  totalTransitMinutes: number;
  totalCommittedMinutes: number;
  warnings: Warning[];
  /** Per-activity weather odds, when weather was supplied. */
  weatherSuitability?: WeatherSuitability[];
  /** Stops the weather policy flags for an automatic re-plan. */
  weatherReplanStopIds?: string[];
};

const timeToMinutes = (hhmm: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
};

export class ItineraryConstraintEngine {
  public evaluateDay(day: ItineraryDay, pace: "relaxed" | "balanced" | "intense" = "balanced", weather?: DayWeather): DayFeasibility {
    const warnings: Warning[] = [];
    const totalActivityMinutes = day.stops.reduce((sum, stop) => sum + stop.estimatedDurationMinutes, 0);
    const totalTransitMinutes = day.totalTransitMinutes;
    const totalCommittedMinutes = totalActivityMinutes + totalTransitMinutes;

    if (day.stops.length > 6) {
      warnings.push({ severity: "warning", code: "TOO_MANY_STOPS", message: `Day has ${day.stops.length} stops.`, suggestedFix: "Reduce to 4-6 stops." });
    }
    if (totalTransitMinutes > 180) {
      warnings.push({ severity: "critical", code: "TOO_MUCH_TRANSIT", message: `Transit is too high (${totalTransitMinutes} min).`, suggestedFix: "Re-cluster route or split day." });
    } else if (totalTransitMinutes > 120) {
      warnings.push({ severity: "warning", code: "TRANSIT_HEAVY", message: `Transit is heavy (${totalTransitMinutes} min).`, suggestedFix: "Prefer nearby stops." });
    }

    const paceLimit = pace === "relaxed" ? 420 : pace === "intense" ? 660 : 540;
    if (totalCommittedMinutes > paceLimit + 120) {
      warnings.push({ severity: "critical", code: "OVERPACKED_DAY", message: `Total committed time ${totalCommittedMinutes} min is unrealistic.`, suggestedFix: "Drop 1-2 stops." });
    } else if (totalCommittedMinutes > paceLimit) {
      warnings.push({ severity: "warning", code: "TIGHT_DAY", message: `Total committed time ${totalCommittedMinutes} min is tight.`, suggestedFix: "Add buffer time." });
    }

    const timedStops = day.stops.filter((s) => s.startTime && s.endTime);
    if (timedStops.length > 0) {
      const starts = timedStops.map((s) => timeToMinutes(s.startTime as string)).filter((n): n is number => n !== null);
      const ends = timedStops.map((s) => timeToMinutes(s.endTime as string)).filter((n): n is number => n !== null);
      if (starts.length && Math.min(...starts) < 8 * 60) {
        warnings.push({ severity: "warning", code: "EARLY_START", message: "Day starts too early.", suggestedFix: "Start after 08:00." });
      }
      if (ends.length && Math.max(...ends) > 22 * 60) {
        warnings.push({ severity: "warning", code: "LATE_END", message: "Day ends too late.", suggestedFix: "End before 22:00." });
      }
      for (const stop of timedStops) {
        const start = timeToMinutes(stop.startTime as string);
        const end = timeToMinutes(stop.endTime as string);
        if (start !== null && end !== null && end <= start) {
          warnings.push({ severity: "critical", code: "IMPOSSIBLE_ASSUMPTION", message: `Stop ${stop.name} has invalid time range.`, suggestedFix: "Fix start/end times." });
        }
      }
    }

    const hasLunch = day.meals?.some((m) => m.mealType === "lunch") ?? false;
    const hasDinner = day.meals?.some((m) => m.mealType === "dinner") ?? false;
    if (!hasLunch || !hasDinner) {
      warnings.push({ severity: "warning", code: "MEAL_GAP", message: "Missing explicit lunch or dinner gap.", suggestedFix: "Add meal windows." });
    }

    const missingCoords = day.stops.filter((s) => !s.coordinates).length;
    if (missingCoords > 0) {
      warnings.push({ severity: missingCoords > 2 ? "critical" : "warning", code: "MISSING_COORDINATES", message: `${missingCoords} stops missing coordinates.`, suggestedFix: "Resolve stop geocodes." });
    }

    let backtracking = 0;
    for (let i = 2; i < day.stops.length; i += 1) {
      const a = day.stops[i - 2].coordinates;
      const c = day.stops[i].coordinates;
      if (a && c) {
        const delta = Math.abs(a.lat - c.lat) + Math.abs(a.lng - c.lng);
        if (delta < 0.005) backtracking += 1;
      }
    }
    if (backtracking > 0) {
      warnings.push({ severity: backtracking > 1 ? "warning" : "info", code: "ROUTE_BACKTRACKING", message: "Route appears to revisit prior areas.", suggestedFix: "Reorder stops geographically." });
    }

    let weatherSuitability: WeatherSuitability[] | undefined;
    let weatherReplanStopIds: string[] | undefined;
    if (weather) {
      const assessment = assessDayWeather(day, weather);
      weatherSuitability = assessment.suitabilities;
      weatherReplanStopIds = assessment.hardReplanStopIds;
      warnings.push(...assessment.warnings);
    }

    return { totalActivityMinutes, totalTransitMinutes, totalCommittedMinutes, warnings, weatherSuitability, weatherReplanStopIds };
  }
}
