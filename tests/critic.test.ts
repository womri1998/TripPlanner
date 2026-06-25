import { describe, expect, it } from "vitest";
import { ConstraintCriticAgent } from "../src/agents/constraintCriticAgent";

describe("ConstraintCriticAgent", () => {
  it("flags overpacked day", () => {
    const critic = new ConstraintCriticAgent();
    const { days } = critic.reviewDays([
      {
        dayNumber: 1,
        title: "Busy day",
        summary: "",
        stops: Array.from({ length: 6 }, (_, i) => ({
          id: `${i}`,
          name: `Stop ${i}`,
          category: "sight",
          description: "",
          estimatedDurationMinutes: 120,
          reviews: [],
          photos: [],
          sourceRefs: [],
          warnings: []
        })),
        routeSegments: [],
        meals: [],
        mealSlots: [],
        totalActivityMinutes: 0,
        totalTransitMinutes: 120,
        warnings: []
      }
    ], "balanced");
    expect(days[0].warnings.some((w) => w.code === "OVERPACKED_DAY" || w.code === "TIGHT_DAY")).toBe(true);
  });
});
