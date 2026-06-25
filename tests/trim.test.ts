import { describe, expect, it } from "vitest";
import { buildTrimOptions } from "@tripplanner/core/trim";
import { adjustDaySchedule } from "@tripplanner/core/schedule";
import { ItineraryDay, RouteSegment, Stop, TripPlan } from "@tripplanner/core/schemas";
import { Visit } from "@tripplanner/core/progress";

const stop = (id: string, startTime: string, endTime: string): Stop => ({
  id,
  name: id,
  category: "Viewpoint",
  description: "",
  startTime,
  endTime,
  estimatedDurationMinutes: 60,
  activityType: "nature",
  reviews: [],
  photos: [],
  sourceRefs: [],
  warnings: []
});

const leg = (origin: string, destination: string): RouteSegment => ({
  id: `${origin}-${destination}`,
  dayNumber: 1,
  originStopId: origin,
  destinationStopId: destination,
  mode: "walking",
  durationMinutes: 30,
  status: "available"
});

const day: ItineraryDay = {
  dayNumber: 1,
  title: "Day 1",
  summary: "",
  stops: [stop("s1", "09:00", "10:00"), stop("s2", "10:30", "11:30"), stop("s3", "12:00", "13:00")],
  routeSegments: [leg("s1", "s2"), leg("s2", "s3")],
  meals: [],
  mealSlots: [],
  totalActivityMinutes: 180,
  totalTransitMinutes: 60,
  warnings: []
};

const plan: TripPlan = {
  id: "t1",
  title: "Trip",
  destination: "Kyoto",
  summary: "",
  assumptions: [],
  days: [day],
  globalWarnings: [],
  alternatives: [],
  members: [],
  todos: [],
  createdAt: "",
  updatedAt: ""
};

// Arrived at s1 an hour late and still there → the day overruns.
const lateVisits: Visit[] = [
  { stopId: "s1", dayNumber: 1, arrivedAt: new Date(2026, 5, 21, 10, 0).toISOString(), dwellMinutes: 60, source: "inferred" }
];
const now = new Date(2026, 5, 21, 10, 30);

describe("buildTrimOptions", () => {
  it("returns nothing when the day is on schedule", () => {
    const onTime: Visit[] = [
      { stopId: "s1", dayNumber: 1, arrivedAt: new Date(2026, 5, 21, 9, 0).toISOString(), dwellMinutes: 60, source: "inferred" }
    ];
    expect(buildTrimOptions({ plan, dayNumber: 1, visits: onTime, now: new Date(2026, 5, 21, 9, 30) })).toHaveLength(0);
  });

  it("offers skip and shorten options that reduce the projected finish", () => {
    const baseline = adjustDaySchedule({ day, visits: lateVisits, now });
    expect(baseline.overrunMinutes).toBeGreaterThan(0);

    const options = buildTrimOptions({ plan, dayNumber: 1, visits: lateVisits, now });
    expect(options.length).toBeGreaterThan(0);
    expect(options.some((option) => option.kind === "skip")).toBe(true);

    for (const option of options) {
      expect(option.savedMinutes).toBeGreaterThan(0);
      const trimmedDay = option.nextPlan.days.find((candidate) => candidate.dayNumber === 1)!;
      const after = adjustDaySchedule({ day: trimmedDay, visits: lateVisits, now });
      expect(after.projectedEndMin!).toBeLessThan(baseline.projectedEndMin!);
    }
  });

  it("drops the stop from the plan when a skip option is applied", () => {
    const options = buildTrimOptions({ plan, dayNumber: 1, visits: lateVisits, now });
    const skip = options.find((option) => option.kind === "skip")!;
    const trimmedDay = skip.nextPlan.days.find((candidate) => candidate.dayNumber === 1)!;
    expect(trimmedDay.stops.length).toBe(day.stops.length - 1);
    // The visited stop is never the one removed.
    expect(trimmedDay.stops.some((candidate) => candidate.id === "s1")).toBe(true);
  });
});
