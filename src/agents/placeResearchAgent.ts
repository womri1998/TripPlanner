import { ItineraryDay, TripPlan, Warning } from "../domain/schemas";
import { IPlaceProvider, PlaceCandidate } from "../tools/providers/types";

type Stop = TripPlan["days"][number]["stops"][number];

export class PlaceResearchAgent {
  public constructor(private readonly placeProvider: IPlaceProvider) {}

  public async enrichDays(destination: string, days: Omit<ItineraryDay, "stops" | "totalActivityMinutes" | "totalTransitMinutes" | "warnings">[]): Promise<ItineraryDay[]> {
    const resolvedDays: ItineraryDay[] = [];

    for (const day of days) {
      const dayWarnings: Warning[] = [];
      const candidates: PlaceCandidate[] = ["Landmark", "Museum", "Neighborhood Walk", "Food Spot"].map((label) => ({
        query: `${destination} ${label}`,
        name: `${destination} ${label}`,
        category: label,
        description: `Recommendation for ${label.toLowerCase()} in ${destination}.`,
        estimatedDurationMinutes: label === "Food Spot" ? 75 : 90,
        costLevel: label === "Neighborhood Walk" ? "free" : "medium"
      }));

      const stops: Stop[] = [];
      for (const [index, candidate] of candidates.entries()) {
        const enriched = await this.placeProvider.enrichPlace(destination, candidate, day.dayNumber + index);
        if (enriched.ok) {
          stops.push({
            id: `${day.dayNumber}-${index + 1}`,
            name: enriched.data.name,
            category: enriched.data.category,
            description: enriched.data.description,
            coordinates: enriched.data.coordinates,
            estimatedDurationMinutes: enriched.data.estimatedDurationMinutes,
            costLevel: enriched.data.costLevel,
            sourceRefs: [{ label: enriched.data.sourceLabel, type: "mock" }]
          });
        } else {
          dayWarnings.push({ severity: "warning", code: enriched.error.code, message: enriched.error.message, suggestedFix: "Review stop details or switch provider settings." });
          stops.push({
            id: `${day.dayNumber}-${index + 1}`,
            name: candidate.name,
            category: candidate.category,
            description: candidate.description,
            estimatedDurationMinutes: candidate.estimatedDurationMinutes,
            costLevel: candidate.costLevel,
            warnings: [{ severity: "warning", code: enriched.error.code, message: enriched.error.message }],
            sourceRefs: [{ label: "Provider fallback", type: "manual" }]
          });
        }
      }

      resolvedDays.push({ ...day, stops, totalActivityMinutes: 0, totalTransitMinutes: 0, warnings: dayWarnings });
    }

    return resolvedDays;
  }
}
