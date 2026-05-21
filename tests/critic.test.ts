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
        stops: [],
        totalActivityMinutes: 600,
        totalTransitMinutes: 80,
        warnings: []
      }
    ], "balanced");
    expect(days[0].warnings.some((w) => w.code === "OVERPACKED_DAY")).toBe(true);
  });
});
