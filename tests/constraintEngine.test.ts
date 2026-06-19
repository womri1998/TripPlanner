import { describe, expect, it } from "vitest";
import { ItineraryConstraintEngine } from "../src/domain/constraintEngine";
import { ItineraryDay } from "../src/domain/schemas";

const mkDay = (overrides: Partial<ItineraryDay> = {}): ItineraryDay => ({
  dayNumber: 1,
  title: "Day 1",
  summary: "",
  stops: [
    { id: "1", name: "A", category: "museum", description: "", coordinates: { lat: 40.1, lng: -73.9 }, estimatedDurationMinutes: 90 },
    { id: "2", name: "B", category: "park", description: "", coordinates: { lat: 40.12, lng: -73.88 }, estimatedDurationMinutes: 60 },
    { id: "3", name: "C", category: "food", description: "", coordinates: { lat: 40.14, lng: -73.85 }, estimatedDurationMinutes: 75 }
  ],
  meals: [{ mealType: "lunch", note: "12:30" }, { mealType: "dinner", note: "19:00" }],
  totalActivityMinutes: 0,
  totalTransitMinutes: 60,
  warnings: [],
  ...overrides
});

describe("ItineraryConstraintEngine", () => {
  const engine = new ItineraryConstraintEngine();

  it("feasible relaxed city day", () => {
    const result = engine.evaluateDay(mkDay(), "relaxed");
    expect(result.warnings.some((w) => w.severity === "critical")).toBe(false);
  });

  it("overpacked city day", () => {
    const day = mkDay({
      stops: Array.from({ length: 7 }, (_, i) => ({ id: `${i}`, name: `S${i}`, category: "sight", description: "", coordinates: { lat: 41 + i * 0.01, lng: 2 + i * 0.01 }, estimatedDurationMinutes: 110 })),
      totalTransitMinutes: 150
    });
    const result = engine.evaluateDay(day, "balanced");
    expect(result.warnings.some((w) => w.code === "OVERPACKED_DAY" || w.code === "TIGHT_DAY")).toBe(true);
    expect(result.warnings.some((w) => w.code === "TOO_MANY_STOPS")).toBe(true);
  });

  it("impossible road trip day", () => {
    const day = mkDay({
      stops: [
        { id: "1", name: "Start", category: "", description: "", coordinates: { lat: 34, lng: -118 }, estimatedDurationMinutes: 60, startTime: "06:00", endTime: "05:50" },
        { id: "2", name: "Far", category: "", description: "", coordinates: { lat: 37, lng: -122 }, estimatedDurationMinutes: 120, startTime: "23:00", endTime: "23:30" }
      ],
      totalTransitMinutes: 420
    });
    const result = engine.evaluateDay(day, "intense");
    expect(result.warnings.some((w) => w.code === "IMPOSSIBLE_ASSUMPTION")).toBe(true);
    expect(result.warnings.some((w) => w.code === "TOO_MUCH_TRANSIT")).toBe(true);
  });

  it("missing coordinate data", () => {
    const day = mkDay({ stops: [{ id: "1", name: "A", category: "", description: "", estimatedDurationMinutes: 60 }] as ItineraryDay["stops"] });
    const result = engine.evaluateDay(day, "balanced");
    expect(result.warnings.some((w) => w.code === "MISSING_COORDINATES")).toBe(true);
  });

  it("day with no meal gaps", () => {
    const day = mkDay({ meals: [{ mealType: "snack", note: "" }] });
    const result = engine.evaluateDay(day, "balanced");
    expect(result.warnings.some((w) => w.code === "MEAL_GAP")).toBe(true);
  });
});
