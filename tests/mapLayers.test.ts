import { describe, expect, it } from "vitest";
import { getSegmentVisualStyle, getVisibleDayNumbers } from "../src/components/TripMap";
import { TripPlan } from "@tripplanner/core/schemas";

const plan = {
  days: [{ dayNumber: 1 }, { dayNumber: 2 }, { dayNumber: 3 }]
} as TripPlan;

describe("map layer selection", () => {
  it("shows all days only in trip mode", () => {
    expect(getVisibleDayNumbers(plan, "trip", 2)).toEqual([1, 2, 3]);
    expect(getVisibleDayNumbers(plan, "day", 2)).toEqual([2]);
    expect(getVisibleDayNumbers(plan, "segment", 2)).toEqual([2]);
  });

  it("compresses trip routes and isolates the selected segment", () => {
    expect(getSegmentVisualStyle("trip", false)).toEqual({ strokeOpacity: 0.45, strokeWeight: 3 });
    expect(getSegmentVisualStyle("segment", false)).toEqual({ strokeOpacity: 0.16, strokeWeight: 5 });
    expect(getSegmentVisualStyle("segment", true)).toEqual({ strokeOpacity: 0.9, strokeWeight: 8 });
  });
});
