import { describe, expect, it } from "vitest";
import { decodePolyline, haversineMeters, nearestPointMeters } from "@tripplanner/core/geo";

describe("decodePolyline", () => {
  it("decodes the canonical Google example", () => {
    const points = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(points).toHaveLength(3);
    expect(points[0].lat).toBeCloseTo(38.5, 4);
    expect(points[0].lng).toBeCloseTo(-120.2, 4);
    expect(points[2].lat).toBeCloseTo(43.252, 3);
    expect(points[2].lng).toBeCloseTo(-126.453, 3);
  });
  it("returns an empty array for empty input", () => {
    expect(decodePolyline("")).toEqual([]);
  });
});

describe("haversineMeters", () => {
  it("is zero for the same point", () => {
    expect(haversineMeters({ lat: 35, lng: 135 }, { lat: 35, lng: 135 })).toBe(0);
  });

  it("matches the known ~111 km per degree of longitude at the equator", () => {
    const meters = haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 });
    expect(meters).toBeGreaterThan(111_000);
    expect(meters).toBeLessThan(111_700);
  });

  it("is symmetric", () => {
    const a = { lat: 48.8566, lng: 2.3522 };
    const b = { lat: 41.9028, lng: 12.4964 };
    expect(haversineMeters(a, b)).toBeCloseTo(haversineMeters(b, a), 5);
  });
});

describe("nearestPointMeters", () => {
  it("returns the closest candidate", () => {
    const from = { lat: 0, lng: 0 };
    const result = nearestPointMeters(from, [
      { lat: 0, lng: 2, id: "far" },
      { lat: 0, lng: 0.5, id: "near" }
    ]);
    expect(result?.point.id).toBe("near");
  });

  it("returns null for an empty list", () => {
    expect(nearestPointMeters({ lat: 0, lng: 0 }, [])).toBeNull();
  });
});
