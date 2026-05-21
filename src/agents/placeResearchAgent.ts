import { ItineraryDay, TripPlan } from "../domain/schemas";
import { getDestinationCenter, offsetPoint } from "../tools/mockData";

type Stop = TripPlan["days"][number]["stops"][number];

export class PlaceResearchAgent {
  public enrichDays(destination: string, days: Omit<ItineraryDay, "stops" | "totalActivityMinutes" | "totalTransitMinutes" | "warnings">[]): ItineraryDay[] {
    const center = getDestinationCenter(destination);
    return days.map((day) => {
      const stops: Stop[] = ["Landmark", "Museum", "Neighborhood Walk", "Food Spot"].map((label, i) => ({
        id: `${day.dayNumber}-${i + 1}`,
        name: `${destination} ${label}`,
        category: label,
        description: `Mocked ${label.toLowerCase()} recommendation for MVP planning flow.`,
        coordinates: offsetPoint(center.lat, center.lng, day.dayNumber + i),
        estimatedDurationMinutes: i === 3 ? 75 : 90,
        costLevel: i === 2 ? "free" : "medium",
        sourceRefs: [{ label: "Mock source", type: "mock" }]
      }));
      return { ...day, stops, totalActivityMinutes: 0, totalTransitMinutes: 0, warnings: [] };
    });
  }
}
