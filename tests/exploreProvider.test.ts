import { describe, expect, it } from "vitest";
import { assembleExplore } from "../src/server/explore";
import { exploreRequestSchema } from "@tripplanner/core/explore";
import { haversineMeters } from "@tripplanner/core/geo";
import { MockTravelDataProvider } from "../src/tools/providers/mockTravelDataProvider";
import { offsetPoint } from "../src/tools/mockData";

const provider = new MockTravelDataProvider();
const origin = { lat: 35, lng: 135 };

describe("MockTravelDataProvider explore capabilities", () => {
  it("returns nearby places", async () => {
    const result = await provider.placeProvider.searchNearby!({ center: origin, radiusM: 1000 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.length).toBeGreaterThan(0);
  });

  it("returns a travel matrix leg per destination", async () => {
    const result = await provider.routesProvider.estimateMatrix!(origin, [{ id: "x", lat: 35.01, lng: 135.01 }], "walking");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data[0].id).toBe("x");
      expect(result.data[0].status).toBe("available");
      expect(result.data[0].durationMinutes).toBeGreaterThan(0);
    }
  });
});

describe("assembleExplore", () => {
  it("merges planned stops with live discoveries and scores each with per-mode travel", async () => {
    const request = exploreRequestSchema.parse({
      lat: origin.lat,
      lng: origin.lng,
      radiusM: 5000,
      plannedStops: [{ stopId: "p1", dayNumber: 1, name: "My Stop", coordinates: { lat: 35.001, lng: 135.001 } }]
    });
    const result = await assembleExplore(provider, request);

    expect(result.items.length).toBeGreaterThan(1);
    expect(result.items.some((item) => item.source === "planned" && item.stopId === "p1")).toBe(true);
    expect(result.items.some((item) => item.source === "live")).toBe(true);
    for (const item of result.items) {
      expect(item.travel).toHaveLength(request.modes.length);
      expect(item.score.fun.score).toBeGreaterThanOrEqual(0);
    }
    const planned = result.items.find((item) => item.stopId === "p1");
    expect(planned?.travel.every((leg) => leg.status === "available")).toBe(true);
  });

  it("dedupes a live place that coincides with a planned stop", async () => {
    const coincident = offsetPoint(origin.lat, origin.lng, 1); // matches mock-nearby-0
    const request = exploreRequestSchema.parse({
      lat: origin.lat,
      lng: origin.lng,
      radiusM: 5000,
      plannedStops: [{ stopId: "p1", dayNumber: 1, name: "Dup", coordinates: coincident }]
    });
    const result = await assembleExplore(provider, request);
    const here = result.items.filter((item) => haversineMeters(item.place.coordinates, coincident) < 50);
    expect(here).toHaveLength(1);
    expect(here[0].source).toBe("planned");
  });

  it("excludes already-visited planned stops", async () => {
    const request = exploreRequestSchema.parse({
      lat: origin.lat,
      lng: origin.lng,
      radiusM: 5000,
      plannedStops: [{ stopId: "p1", dayNumber: 1, name: "My Stop", coordinates: { lat: 35.001, lng: 135.001 } }],
      visitedStopIds: ["p1"]
    });
    const result = await assembleExplore(provider, request);
    expect(result.items.some((item) => item.stopId === "p1")).toBe(false);
  });
});
