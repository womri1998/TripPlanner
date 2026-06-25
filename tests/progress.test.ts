import { describe, expect, it } from "vitest";
import { applyVisitOverrides, attachDepartures, inferVisits, TrailPoint, VisitTarget } from "@tripplanner/core/progress";

const MINUTE = 60_000;

const targetA: VisitTarget = { stopId: "a", dayNumber: 1, coordinates: { lat: 35, lng: 135 } };
const targetB: VisitTarget = { stopId: "b", dayNumber: 1, coordinates: { lat: 36, lng: 136 } };

describe("inferVisits", () => {
  it("counts a stop as visited after a long enough dwell", () => {
    const trail: TrailPoint[] = [0, 2, 4, 6, 8, 10, 12].map((m) => ({ lat: 35, lng: 135, t: m * MINUTE }));
    const visits = inferVisits([targetA], trail);
    expect(visits).toHaveLength(1);
    expect(visits[0].stopId).toBe("a");
    expect(visits[0].dwellMinutes).toBeGreaterThanOrEqual(10);
    expect(visits[0].source).toBe("inferred");
  });

  it("does not count a brief pass-through", () => {
    const dwell: TrailPoint[] = [0, 2, 4, 6, 8, 10, 12].map((m) => ({ lat: 35, lng: 135, t: m * MINUTE }));
    const passBy: TrailPoint[] = [20, 22].map((m) => ({ lat: 36, lng: 136, t: m * MINUTE }));
    const visits = inferVisits([targetA, targetB], [...dwell, ...passBy]);
    expect(visits.map((visit) => visit.stopId)).toEqual(["a"]);
  });

  it("rejects a stop the trail never approaches", () => {
    const trail: TrailPoint[] = [0, 5, 10].map((m) => ({ lat: 10, lng: 10, t: m * MINUTE }));
    expect(inferVisits([targetA], trail)).toHaveLength(0);
  });
});

describe("applyVisitOverrides", () => {
  const inferred = inferVisits([targetA], [0, 2, 4, 6, 8, 10, 12].map((m) => ({ lat: 35, lng: 135, t: m * MINUTE })));

  it("adds a manual visit the trail missed", () => {
    const result = applyVisitOverrides(inferred, { b: true }, [targetA, targetB]);
    const b = result.find((visit) => visit.stopId === "b");
    expect(b?.source).toBe("manual");
  });

  it("clears an inferred visit when overridden to false", () => {
    const result = applyVisitOverrides(inferred, { a: false }, [targetA]);
    expect(result.find((visit) => visit.stopId === "a")).toBeUndefined();
  });
});

describe("attachDepartures", () => {
  const inferred = inferVisits([targetA], [0, 2, 4, 6, 8, 10, 12].map((m) => ({ lat: 35, lng: 135, t: m * MINUTE })));

  it("stamps a departure time onto the matching visit only", () => {
    const departedAt = new Date(2026, 5, 21, 12, 30).toISOString();
    const result = attachDepartures(inferred, { a: departedAt });
    expect(result.find((visit) => visit.stopId === "a")?.departedAt).toBe(departedAt);
  });

  it("leaves visits without a recorded departure untouched", () => {
    expect(attachDepartures(inferred, {})[0].departedAt).toBeUndefined();
  });
});
