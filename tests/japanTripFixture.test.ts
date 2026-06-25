import { describe, expect, it } from "vitest";
import { japanTripPlan, japanTripRequest } from "../src/tools/sampleTrips/japanTrip";
import { ItineraryConstraintEngine } from "@tripplanner/core/constraintEngine";
import { scoreTrip } from "@tripplanner/core/metrics";
import { tripPlanSchema, tripRequestSchema } from "@tripplanner/core/schemas";

describe("Japan sample trip fixture", () => {
  it("is a valid TripPlan and TripRequest", () => {
    // The module already parses on import; re-parsing guards against drift.
    expect(() => tripPlanSchema.parse(japanTripPlan)).not.toThrow();
    expect(() => tripRequestSchema.parse(japanTripRequest)).not.toThrow();
  });

  it("covers the whole multi-region trip", () => {
    expect(japanTripPlan.destination).toBe("Japan");
    expect(japanTripPlan.days.length).toBeGreaterThanOrEqual(20);
    // dayNumbers are unique and sequential
    const numbers = japanTripPlan.days.map((d) => d.dayNumber);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("includes the real Tokyo opening stops", () => {
    const day1 = japanTripPlan.days[0];
    expect(day1.stops.map((s) => s.name)).toContain("Shibuya Scramble Square");
    expect(day1.stops.some((s) => s.name === "Hachikō Memorial Statue")).toBe(true);
  });

  it("includes the four internal flights", () => {
    const flightNames = japanTripPlan.days
      .flatMap((d) => d.stops)
      .filter((s) => s.category === "Flight")
      .map((s) => s.name);
    expect(flightNames.length).toBe(4);
    expect(flightNames.join(" ")).toMatch(/JL531/);
    expect(flightNames.join(" ")).toMatch(/JL639/);
  });

  it("carries the saved food lists as stops", () => {
    const allStops = japanTripPlan.days.flatMap((d) => d.stops);
    expect(allStops.some((s) => s.name === "Sushisho Masa")).toBe(true); // Tokyo
    expect(allStops.some((s) => s.name === "Kichi Kichi Omurice")).toBe(true); // Kyoto
    expect(allStops.some((s) => s.name === "Izakaya Toyo")).toBe(true); // Osaka
  });

  it("every stop has a unique id and positive duration", () => {
    const ids = japanTripPlan.days.flatMap((d) => d.stops.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(japanTripPlan.days.flatMap((d) => d.stops).every((s) => s.estimatedDurationMinutes > 0)).toBe(true);
  });

  it("can be run through the constraint engine and trip metrics", () => {
    const engine = new ItineraryConstraintEngine();
    for (const day of japanTripPlan.days) {
      expect(() => engine.evaluateDay(day, japanTripRequest.pace ?? "balanced")).not.toThrow();
    }
    const metrics = scoreTrip(japanTripPlan);
    expect(metrics.totals.days).toBe(japanTripPlan.days.length);
  });

  it("carries a multi-currency context and a real-money trip total", () => {
    expect(japanTripPlan.currency?.local).toBe("JPY");
    expect(japanTripPlan.currency?.home).toBe("ILS");
    const metrics = scoreTrip(japanTripPlan);
    expect(metrics.totals.homeCurrency).toBe("ILS");
    expect(metrics.totals.moneyHome).not.toBeNull();
    expect(metrics.totals.moneyHome ?? 0).toBeGreaterThan(0);
  });

  it("colour-codes every stop and prices the food stops", () => {
    const stops = japanTripPlan.days.flatMap((day) => day.stops);
    expect(stops.every((stop) => Boolean(stop.activityType))).toBe(true);
    expect(stops.some((stop) => stop.activityType === "food")).toBe(true);
    expect(stops.some((stop) => stop.activityType === "transport")).toBe(true);
    // Priced stops carry concrete yen amounts.
    const priced = stops.filter((stop) => stop.estimatedCost);
    expect(priced.length).toBeGreaterThan(20);
    expect(priced.every((stop) => stop.estimatedCost?.currency === "JPY")).toBe(true);
  });

  it("gives every day route segments with a transport mode", () => {
    for (const day of japanTripPlan.days) {
      if (day.stops.length < 2) continue;
      expect(day.routeSegments.length).toBe(day.stops.length - 1);
      expect(day.routeSegments.every((segment) => Boolean(segment.mode))).toBe(true);
    }
  });

  it("models the travelling party with distinct roles and a trip checklist", () => {
    expect(japanTripPlan.members.length).toBeGreaterThanOrEqual(2);
    expect(japanTripPlan.members.filter((member) => member.role === "owner")).toHaveLength(1);
    expect(new Set(japanTripPlan.members.map((member) => member.role)).size).toBeGreaterThan(1);

    expect(japanTripPlan.todos.length).toBeGreaterThan(5);
    expect(japanTripPlan.todos.some((todo) => todo.category === "insurance")).toBe(true);
    expect(japanTripPlan.todos.some((todo) => todo.category === "reservation")).toBe(true);
    // Some reservations are situational (may not need booking).
    expect(japanTripPlan.todos.some((todo) => todo.reservationOptional)).toBe(true);
    // Statuses span more than one value (booked / todo / optional / …).
    expect(new Set(japanTripPlan.todos.map((todo) => todo.status)).size).toBeGreaterThan(1);
  });
});
