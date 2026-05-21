import { TripRequest, ItineraryDay } from "../domain/schemas";

export class PlannerAgent {
  public buildSkeleton(request: TripRequest): Omit<ItineraryDay, "stops" | "totalActivityMinutes" | "totalTransitMinutes" | "warnings">[] {
    const days = request.numberOfDays ?? 3;
    return Array.from({ length: days }, (_, idx) => ({
      dayNumber: idx + 1,
      date: request.startDate,
      title: `Day ${idx + 1} in ${request.destination}`,
      summary: `Balanced day focused on ${(request.interests ?? ["highlights"]).join(", ")}`,
      meals: [{ mealType: "lunch", note: "Plan near your midday attraction." }]
    }));
  }
}
