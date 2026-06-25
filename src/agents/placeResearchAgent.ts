import { ItineraryDay, PlannerDayDraft, Stop, Warning } from "@tripplanner/core/schemas";
import { IPlaceProvider } from "../tools/providers/types";

export class PlaceResearchAgent {
  public constructor(private readonly placeProvider: IPlaceProvider) {}

  public async enrichDays(destination: string, days: PlannerDayDraft[]): Promise<ItineraryDay[]> {
    const resolvedDays: ItineraryDay[] = [];

    for (const day of days) {
      const dayWarnings: Warning[] = [];
      const stops: Stop[] = [];

      for (const [index, candidate] of day.stops.entries()) {
        const enriched = await this.placeProvider.enrichPlace(destination, candidate, day.dayNumber * 20 + index);
        if (enriched.ok) {
          stops.push({
            id: `${day.dayNumber}-${index + 1}`,
            ...enriched.data,
            activityType: enriched.data.activityType ?? candidate.activityType
          });
          continue;
        }

        const warning: Warning = {
          severity: enriched.error.code === "MISSING_API_KEY" ? "critical" : "warning",
          code: enriched.error.code,
          message: enriched.error.message,
          suggestedFix: enriched.error.code === "MISSING_API_KEY"
            ? "Configure GOOGLE_MAPS_SERVER_API_KEY and enable Places API (New)."
            : "Ask the planner to replace this stop or choose a verified Google result."
        };
        dayWarnings.push(warning);
        stops.push({
          id: `${day.dayNumber}-${index + 1}`,
          searchQuery: candidate.searchQuery,
          name: candidate.suggestedName,
          category: candidate.category,
          description: candidate.description,
          reason: candidate.reason,
          estimatedDurationMinutes: candidate.estimatedDurationMinutes,
          costLevel: candidate.costLevel,
          activityType: candidate.activityType,
          startTime: candidate.startTime,
          endTime: candidate.endTime,
          travelModeFromPrevious: candidate.travelModeFromPrevious,
          warnings: [warning],
          sourceRefs: [{ label: "Unverified LLM suggestion", type: "llm" }],
          photos: [],
          reviews: []
        });
      }

      resolvedDays.push({
        dayNumber: day.dayNumber,
        date: day.date,
        title: day.title,
        summary: day.summary,
        stops,
        routeSegments: [],
        meals: day.meals,
        mealSlots: [],
        totalActivityMinutes: 0,
        totalTransitMinutes: 0,
        warnings: dayWarnings
      });
    }

    return resolvedDays;
  }
}
