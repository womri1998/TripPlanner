import { describe, expect, it } from "vitest";
import { buildNudges } from "@tripplanner/core/nudges";
import { ItineraryDay, MealSlot, Stop, TripPlan } from "@tripplanner/core/schemas";

const stop = (over: Partial<Stop>): Stop => ({
  id: "s",
  name: "Stop",
  category: "",
  description: "",
  estimatedDurationMinutes: 60,
  reviews: [],
  photos: [],
  sourceRefs: [],
  warnings: [],
  ...over
});

const lunchSlot: MealSlot = { id: "m1", mealType: "lunch", options: [{ name: "Sushi Place" }] };

const day = (stops: Stop[]): ItineraryDay => ({
  dayNumber: 1,
  title: "Day 1",
  summary: "",
  stops,
  routeSegments: [],
  meals: [],
  mealSlots: [lunchSlot],
  totalActivityMinutes: 0,
  totalTransitMinutes: 0,
  warnings: []
});

const plan = (stops: Stop[]): TripPlan => ({
  id: "t1",
  title: "Trip",
  destination: "Kyoto",
  summary: "",
  assumptions: [],
  days: [day(stops)],
  globalWarnings: [],
  alternatives: [],
  members: [],
  todos: [],
  createdAt: "",
  updatedAt: ""
});

const stops = [
  stop({ id: "v1", name: "North Viewpoint", category: "Viewpoint", activityType: "nature" }),
  stop({ id: "v2", name: "South Viewpoint", category: "Viewpoint", activityType: "nature" }),
  stop({ id: "r1", name: "Ramen Bar", category: "Restaurant", activityType: "food" })
];

const lunchtime = new Date(2026, 5, 21, 13, 30);

describe("buildNudges — skipped meal", () => {
  it("fires after two non-food stops past lunch with nothing eaten", () => {
    const nudges = buildNudges({ plan: plan(stops), visitedStopIds: ["v1", "v2"], now: lunchtime, dayNumber: 1 });
    const meal = nudges.find((nudge) => nudge.kind === "skipped_meal");
    expect(meal).toBeDefined();
    expect(meal?.suggestion?.name).toBe("Sushi Place");
  });

  it("does not fire when a food stop was already visited", () => {
    const nudges = buildNudges({ plan: plan(stops), visitedStopIds: ["v1", "r1"], now: lunchtime, dayNumber: 1 });
    expect(nudges.find((nudge) => nudge.kind === "skipped_meal")).toBeUndefined();
  });

  it("does not fire outside a meal window", () => {
    const afternoon = new Date(2026, 5, 21, 17, 0);
    const nudges = buildNudges({ plan: plan(stops), visitedStopIds: ["v1", "v2"], now: afternoon, dayNumber: 1 });
    expect(nudges.find((nudge) => nudge.kind === "skipped_meal")).toBeUndefined();
  });
});

describe("buildNudges — next stop", () => {
  it("points to the first unvisited stop in order", () => {
    const nudges = buildNudges({ plan: plan(stops), visitedStopIds: ["v1", "v2"], now: lunchtime, dayNumber: 1 });
    const next = nudges.find((nudge) => nudge.kind === "next_stop");
    expect(next?.stopId).toBe("r1");
  });
});
