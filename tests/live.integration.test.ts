import { describe, expect, it } from "vitest";
import { tripOrchestrator } from "../src/orchestrator/tripOrchestrator";

const liveEnabled = process.env.RUN_LIVE_INTEGRATION_TESTS === "true";

describe.skipIf(!liveEnabled)("live Google + LLM integration", () => {
  it("builds a verified two-day Paris itinerary", async () => {
    const plan = await tripOrchestrator.generate({
      destination: "Paris",
      numberOfDays: 2,
      travelers: 2,
      interests: ["architecture", "food", "local neighborhoods"],
      pace: "balanced",
      transportation: "mixed"
    });
    expect(plan.days).toHaveLength(2);
    expect(plan.days.flatMap((day) => day.stops).every((stop) => Boolean(stop.placeId))).toBe(true);
    expect(plan.days.flatMap((day) => day.routeSegments).some((segment) => Boolean(segment.encodedPolyline))).toBe(true);
  }, 180_000);
});
