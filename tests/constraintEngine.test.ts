import { describe, expect, it } from "vitest";
import { ItineraryConstraintEngine } from "@tripplanner/core/constraintEngine";
import { ItineraryDay, Stop } from "@tripplanner/core/schemas";

const mkStop = (overrides: Partial<Stop> = {}): Stop => ({
  id: "stop",
  name: "Stop",
  category: "sight",
  description: "",
  estimatedDurationMinutes: 60,
  reviews: [],
  photos: [],
  sourceRefs: [],
  warnings: [],
  ...overrides
});

const mkDay = (overrides: Partial<ItineraryDay> = {}): ItineraryDay => ({
  dayNumber: 1,
  title: "Day 1",
  summary: "",
  stops: [
    mkStop({ id: "1", name: "A", category: "museum", coordinates: { lat: 40.1, lng: -73.9 }, estimatedDurationMinutes: 90 }),
    mkStop({ id: "2", name: "B", category: "park", coordinates: { lat: 40.12, lng: -73.88 }, estimatedDurationMinutes: 60 }),
    mkStop({ id: "3", name: "C", category: "food", coordinates: { lat: 40.14, lng: -73.85 }, estimatedDurationMinutes: 75 })
  ],
  routeSegments: [],
  meals: [{ mealType: "lunch", note: "12:30" }, { mealType: "dinner", note: "19:00" }],
  mealSlots: [],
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
      stops: Array.from({ length: 7 }, (_, i) => mkStop({ id: `${i}`, name: `S${i}`, coordinates: { lat: 41 + i * 0.01, lng: 2 + i * 0.01 }, estimatedDurationMinutes: 110 })),
      totalTransitMinutes: 150
    });
    const result = engine.evaluateDay(day, "balanced");
    expect(result.warnings.some((w) => w.code === "OVERPACKED_DAY" || w.code === "TIGHT_DAY")).toBe(true);
    expect(result.warnings.some((w) => w.code === "TOO_MANY_STOPS")).toBe(true);
  });

  it("impossible road trip day", () => {
    const day = mkDay({
      stops: [
        mkStop({ id: "1", name: "Start", coordinates: { lat: 34, lng: -118 }, startTime: "06:00", endTime: "05:50" }),
        mkStop({ id: "2", name: "Far", coordinates: { lat: 37, lng: -122 }, estimatedDurationMinutes: 120, startTime: "23:00", endTime: "23:30" })
      ],
      totalTransitMinutes: 420
    });
    const result = engine.evaluateDay(day, "intense");
    expect(result.warnings.some((w) => w.code === "IMPOSSIBLE_ASSUMPTION")).toBe(true);
    expect(result.warnings.some((w) => w.code === "TOO_MUCH_TRANSIT")).toBe(true);
  });

  it("missing coordinate data", () => {
    const day = mkDay({ stops: [mkStop({ id: "1", name: "A" })] });
    const result = engine.evaluateDay(day, "balanced");
    expect(result.warnings.some((w) => w.code === "MISSING_COORDINATES")).toBe(true);
  });

  it("day with no meal gaps", () => {
    const day = mkDay({ meals: [{ mealType: "snack", note: "" }] });
    const result = engine.evaluateDay(day, "balanced");
    expect(result.warnings.some((w) => w.code === "MEAL_GAP")).toBe(true);
  });

  it("no weather supplied → no weather warnings or suitability", () => {
    const result = engine.evaluateDay(mkDay(), "balanced");
    expect(result.weatherSuitability).toBeUndefined();
    expect(result.warnings.some((w) => w.code.startsWith("WEATHER_"))).toBe(false);
  });

  it("stormy forecast on an outdoor anchor day surfaces a weather replan warning", () => {
    const day = mkDay({
      date: "2026-07-04",
      stops: [mkStop({ id: "1", name: "Ridge Hike", category: "Mountain hiking trail", coordinates: { lat: 46.8, lng: 8.2 }, estimatedDurationMinutes: 300 })]
    });
    const result = engine.evaluateDay(day, "balanced", { source: "forecast", highC: 16, lowC: 9, precipProbability: 0.95, windKt: 18, condition: "storm" });
    expect(result.weatherSuitability?.[0].score).toBeLessThan(0.25);
    expect(result.weatherReplanStopIds).toEqual(["1"]);
    expect(result.warnings.some((w) => w.code === "WEATHER_REPLAN_NEEDED")).toBe(true);
  });
});
