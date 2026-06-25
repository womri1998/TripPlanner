import { describe, expect, it } from "vitest";
import { orderedModes, strokePatternForMode, transportStyle } from "@tripplanner/core/transport";
import { collectModes } from "../src/components/TripMap";
import { TripPlan } from "@tripplanner/core/schemas";

describe("transport styling", () => {
  it("gives every mode a distinct dash pattern", () => {
    expect(transportStyle("car").dash).toBe("solid");
    expect(transportStyle("public_transport").dash).toBe("dashed");
    expect(transportStyle("walking").dash).toBe("dotted");
    expect(transportStyle("bicycling").dash).toBe("dashdot");
  });

  it("solid modes keep the base stroke, patterned modes hide it", () => {
    expect(strokePatternForMode("car").solidStroke).toBe(true);
    expect(strokePatternForMode("walking").solidStroke).toBe(false);
    expect(strokePatternForMode("public_transport").symbolPath).toBe("dash");
    expect(strokePatternForMode("walking").symbolPath).toBe("circle");
  });

  it("orders modes consistently and drops absent ones", () => {
    expect(orderedModes(["car", "walking"])).toEqual(["walking", "car"]);
    expect(orderedModes(["public_transport"])).toEqual(["public_transport"]);
  });
});

describe("collectModes", () => {
  it("collects only drawable modes present in the plan", () => {
    const plan = {
      days: [
        {
          dayNumber: 1,
          routeSegments: [
            { mode: "walking", encodedPolyline: "abc" },
            { mode: "car", encodedPolyline: "def" },
            { mode: "public_transport" } // no polyline → excluded
          ]
        }
      ]
    } as unknown as TripPlan;
    expect(collectModes(plan)).toEqual(["walking", "car"]);
  });
});
