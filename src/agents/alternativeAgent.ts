import { Alternative, ItineraryDay } from "@tripplanner/core/schemas";

export class AlternativeAgent {
  public propose(days: ItineraryDay[]): Alternative[] {
    return days.flatMap((day) => day.warnings.some((w) => w.code === "OVERPACKED_DAY")
      ? [{
          title: `Lighter Day ${day.dayNumber}`,
          description: "Drop one major stop and keep nearby neighborhood + meal focus.",
          affectedDayNumber: day.dayNumber,
          tradeoffs: ["Fewer attractions", "More buffer time", "Less transit fatigue"]
        }]
      : []);
  }

  public lightenDay(days: ItineraryDay[], dayNumber: number): ItineraryDay[] {
    return days.map((day) => {
      if (day.dayNumber !== dayNumber || day.stops.length < 2) return day;
      const stops = day.stops.slice(0, -1);
      return { ...day, stops, routeSegments: [], summary: `${day.summary} (lighter version)` };
    });
  }
}
