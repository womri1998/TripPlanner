import { describe, expect, it } from "vitest";
import {
  compareMetrics,
  metricLevel,
  scoreDay,
  scoreSegment,
  scoreTrip
} from "@tripplanner/core/metrics";
import { ItineraryDay, RouteSegment, TripPlan } from "@tripplanner/core/schemas";

const segment = (over: Partial<RouteSegment>): RouteSegment => ({
  id: "s",
  dayNumber: 1,
  originStopId: "a",
  destinationStopId: "b",
  mode: "walking",
  durationMinutes: 20,
  status: "available",
  ...over
});

const day = (over: Partial<ItineraryDay>): ItineraryDay => ({
  dayNumber: 1,
  title: "Day",
  summary: "",
  stops: [],
  routeSegments: [],
  meals: [],
  mealSlots: [],
  totalActivityMinutes: 0,
  totalTransitMinutes: 0,
  warnings: [],
  ...over
});

describe("metricLevel thresholds", () => {
  it("maps scores to bands", () => {
    expect(metricLevel(0)).toBe("low");
    expect(metricLevel(24)).toBe("low");
    expect(metricLevel(25)).toBe("moderate");
    expect(metricLevel(74)).toBe("high");
    expect(metricLevel(75)).toBe("intense");
    expect(metricLevel(100)).toBe("intense");
  });
});

describe("scoreSegment", () => {
  it("treats a long walk as physically demanding but mentally light", () => {
    const metrics = scoreSegment(segment({ mode: "walking", distanceKm: 6, durationMinutes: 75 }));
    expect(metrics.physical.score).toBeGreaterThanOrEqual(90);
    expect(metrics.mental.score).toBeLessThan(metrics.physical.score);
    expect(metrics.driving.score).toBe(0);
    expect(metrics.cost.score).toBe(0);
  });

  it("treats a long drive as a driving + mental load, not physical", () => {
    const metrics = scoreSegment(segment({ mode: "car", distanceKm: 80, durationMinutes: 90 }));
    expect(metrics.driving.score).toBeGreaterThanOrEqual(90);
    expect(metrics.physical.score).toBeLessThan(20);
    expect(metrics.costEstimate).toBeGreaterThan(0);
  });

  it("rates transit as more mentally taxing than an equal-length walk", () => {
    const transit = scoreSegment(segment({ mode: "public_transport", durationMinutes: 50, distanceKm: 12 }));
    const walk = scoreSegment(segment({ mode: "walking", durationMinutes: 50, distanceKm: 4 }));
    expect(transit.mental.score).toBeGreaterThan(walk.mental.score);
  });

  it("derives distance from duration when distance is missing", () => {
    const metrics = scoreSegment(segment({ mode: "walking", durationMinutes: 60 }));
    expect(metrics.distanceKm).toBeGreaterThan(3);
  });
});

describe("scoreDay", () => {
  it("aggregates walking, stops, and density", () => {
    const metrics = scoreDay(
      day({
        stops: [
          { estimatedDurationMinutes: 120 },
          { estimatedDurationMinutes: 120 },
          { estimatedDurationMinutes: 120 }
        ] as ItineraryDay["stops"],
        routeSegments: [
          segment({ id: "1", mode: "walking", distanceKm: 4, durationMinutes: 50 }),
          segment({ id: "2", mode: "car", distanceKm: 30, durationMinutes: 40 })
        ],
        totalTransitMinutes: 40
      })
    );
    expect(metrics.totals.walkKm).toBeCloseTo(4, 1);
    expect(metrics.totals.driveKm).toBeCloseTo(30, 1);
    expect(metrics.totals.modeSwitches).toBe(1);
    expect(metrics.density.score).toBeGreaterThan(0);
    expect(metrics.reasons.length).toBeGreaterThan(0);
  });

  it("ignores unavailable segments", () => {
    const metrics = scoreDay(
      day({
        routeSegments: [segment({ id: "x", mode: "car", distanceKm: 50, durationMinutes: 60, status: "unavailable" })]
      })
    );
    expect(metrics.totals.driveKm).toBe(0);
    expect(metrics.driving.score).toBe(0);
  });
});

describe("comparison", () => {
  it("flags a lighter plan as easier across dimensions", () => {
    const heavy = scoreDay(
      day({
        stops: [{ estimatedDurationMinutes: 180 }, { estimatedDurationMinutes: 180 }] as ItineraryDay["stops"],
        routeSegments: [segment({ mode: "car", distanceKm: 90, durationMinutes: 110 })],
        totalTransitMinutes: 60
      })
    );
    const light = scoreDay(
      day({
        stops: [{ estimatedDurationMinutes: 60 }] as ItineraryDay["stops"],
        routeSegments: [segment({ mode: "walking", distanceKm: 1, durationMinutes: 12 })],
        totalTransitMinutes: 0
      })
    );
    const deltas = compareMetrics(heavy, light);
    expect(deltas.find((d) => d.dimension === "driving")?.direction).toBe("easier");
    expect(deltas.every((d) => ["easier", "same"].includes(d.direction))).toBe(true);
  });
});

describe("scoreTrip", () => {
  it("rolls up totals and finds the peak day", () => {
    const plan = {
      days: [
        day({
          dayNumber: 1,
          stops: [{ estimatedDurationMinutes: 60 }] as ItineraryDay["stops"],
          routeSegments: [segment({ mode: "walking", distanceKm: 2, durationMinutes: 25 })]
        }),
        day({
          dayNumber: 2,
          stops: [{ estimatedDurationMinutes: 240 }, { estimatedDurationMinutes: 240 }] as ItineraryDay["stops"],
          routeSegments: [segment({ id: "d2", mode: "car", distanceKm: 120, durationMinutes: 140 })],
          totalTransitMinutes: 120
        })
      ]
    } as TripPlan;
    const metrics = scoreTrip(plan);
    expect(metrics.totals.days).toBe(2);
    expect(metrics.totals.driveKm).toBeGreaterThan(100);
    expect(metrics.peakDayNumber).toBe(2);
  });
});
