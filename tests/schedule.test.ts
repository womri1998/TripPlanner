import { describe, expect, it } from "vitest";
import { adjustDaySchedule, formatClock } from "@tripplanner/core/schedule";
import { ItineraryDay, RouteSegment, Stop } from "@tripplanner/core/schemas";
import { Visit } from "@tripplanner/core/progress";

const stop = (id: string, startTime: string, endTime: string): Stop => ({
  id,
  name: id,
  category: "",
  description: "",
  startTime,
  endTime,
  estimatedDurationMinutes: 60,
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

// Internally consistent plan: 60-min stays, 30-min legs.
//  s1 09:00–10:00 → s2 10:30–11:30 → s3 12:00–13:00
const day: ItineraryDay = {
  dayNumber: 1,
  title: "Day 1",
  summary: "",
  stops: [stop("s1", "09:00", "10:00"), stop("s2", "10:30", "11:30"), stop("s3", "12:00", "13:00")],
  routeSegments: [leg("s1", "s2"), leg("s2", "s3")],
  meals: [],
  mealSlots: [],
  totalActivityMinutes: 0,
  totalTransitMinutes: 0,
  warnings: []
};

const visit = (stopId: string, hour: number, minute: number): Visit => ({
  stopId,
  dayNumber: 1,
  arrivedAt: new Date(2026, 5, 21, hour, minute).toISOString(),
  dwellMinutes: 60,
  source: "inferred"
});

describe("adjustDaySchedule", () => {
  it("slides the rest of the day later when the traveller is behind", () => {
    // Arrived at s1 30 min late and still there.
    const schedule = adjustDaySchedule({ day, visits: [visit("s1", 9, 30)], now: new Date(2026, 5, 21, 10, 15) });
    expect(schedule.entries[0].status).toBe("current");
    expect(schedule.entries[1].deltaMinutes).toBe(30);
    expect(schedule.entries[2].deltaMinutes).toBe(30);
    expect(schedule.shiftMinutes).toBe(30);
    expect(schedule.overrunMinutes).toBe(30);
  });

  it("pulls the rest of the day earlier when the traveller is ahead", () => {
    // s1 on time, reached s2 30 min early and still there.
    const schedule = adjustDaySchedule({
      day,
      visits: [visit("s1", 9, 0), visit("s2", 10, 0)],
      now: new Date(2026, 5, 21, 10, 20)
    });
    expect(schedule.entries[0].status).toBe("done");
    expect(schedule.entries[1].status).toBe("current");
    expect(schedule.entries[2].deltaMinutes).toBe(-30);
    expect(schedule.shiftMinutes).toBe(-30);
    expect(schedule.overrunMinutes).toBe(0);
  });

  it("pulls the day earlier when the traveller leaves a stop early", () => {
    // Arrived at s1 on time but departs at 09:30, half an hour before the planned 10:00.
    const visits: Visit[] = [
      {
        stopId: "s1",
        dayNumber: 1,
        arrivedAt: new Date(2026, 5, 21, 9, 0).toISOString(),
        dwellMinutes: 30,
        source: "inferred",
        departedAt: new Date(2026, 5, 21, 9, 30).toISOString()
      }
    ];
    const schedule = adjustDaySchedule({ day, visits, now: new Date(2026, 5, 21, 9, 35) });
    expect(schedule.entries[0].status).toBe("done");
    expect(schedule.entries[1].deltaMinutes).toBe(-30);
    expect(schedule.shiftMinutes).toBe(-30);
  });

  it("delays the first stop when the day starts late and nothing is visited", () => {
    const schedule = adjustDaySchedule({ day, visits: [], now: new Date(2026, 5, 21, 9, 10) });
    expect(schedule.entries[0].status).toBe("upcoming");
    expect(schedule.entries[0].deltaMinutes).toBe(10);
  });

  it("keeps the plan when on time before the day begins", () => {
    const schedule = adjustDaySchedule({ day, visits: [], now: new Date(2026, 5, 21, 8, 30) });
    expect(schedule.entries[0].deltaMinutes).toBe(0);
    expect(schedule.shiftMinutes).toBe(0);
  });
});

describe("formatClock", () => {
  it("formats minutes-of-day and wraps past midnight", () => {
    expect(formatClock(615)).toBe("10:15");
    expect(formatClock(1450)).toBe("00:10");
  });
});
