import { ItineraryDay } from "./schemas";
import { Visit } from "./progress";

/**
 * Real-time day re-timing.
 *
 * A planned day carries, per stop, an estimated start time and stay duration, and
 * a travel time on the leg into it. As the traveller actually moves (GPS visits
 * give real arrival times), the *rest of the day* drifts: arrive late and every
 * later stop slides later; move fast and they pull earlier. This derives the
 * adjusted timeline so the UI can show "you'll now reach X at HH:MM" and warn when
 * the day will overrun. Pure and SDK-free; times are minutes-of-day in the
 * traveller's local clock (same assumption the meal nudges already use).
 */

export type ScheduleStatus = "done" | "current" | "upcoming";

export type ScheduleEntry = {
  stopId: string;
  status: ScheduleStatus;
  /** Planned start, minutes of day, or null when the stop has no set time. */
  plannedStartMin: number | null;
  adjustedStartMin: number | null;
  adjustedEndMin: number | null;
  /** adjustedStart − plannedStart; positive = later than planned, negative = earlier. */
  deltaMinutes: number;
};

export type DaySchedule = {
  entries: ScheduleEntry[];
  /** Representative drift of the remaining day (first upcoming stop's delta). */
  shiftMinutes: number;
  /** How far the projected finish runs past the planned finish (≥ 0). */
  overrunMinutes: number;
  projectedEndMin: number | null;
  plannedEndMin: number | null;
};

const HHMM = /^(\d{1,2}):(\d{2})$/;

const toMin = (value?: string): number | null => {
  if (!value) return null;
  const match = HHMM.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

const dateMin = (date: Date): number => date.getHours() * 60 + date.getMinutes();

/** Format minutes-of-day as HH:MM, wrapping past midnight. */
export const formatClock = (min: number): string => {
  const norm = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(norm / 60)).padStart(2, "0")}:${String(norm % 60).padStart(2, "0")}`;
};

export const adjustDaySchedule = ({
  day,
  visits,
  now
}: {
  day: ItineraryDay;
  visits: Visit[];
  now: Date;
}): DaySchedule => {
  const stops = day.stops;
  const nowMin = dateMin(now);

  // Travel time on the leg arriving into each stop.
  const travelInto = new Map<string, number>();
  for (const segment of day.routeSegments) {
    if (segment.status !== "unavailable") travelInto.set(segment.destinationStopId, segment.durationMinutes);
  }

  const visitByStop = new Map(visits.map((visit) => [visit.stopId, visit]));
  const actualArrival = (stopId: string): number | null => {
    const visit = visitByStop.get(stopId);
    return visit ? dateMin(new Date(visit.arrivedAt)) : null;
  };
  const explicitDeparture = (stopId: string): number | null => {
    const departedAt = visitByStop.get(stopId)?.departedAt;
    return departedAt ? dateMin(new Date(departedAt)) : null;
  };

  let lastVisitedIndex = -1;
  stops.forEach((stop, index) => {
    if (visitByStop.has(stop.id)) lastVisitedIndex = index;
  });

  const entries: ScheduleEntry[] = stops.map((stop) => ({
    stopId: stop.id,
    status: "upcoming",
    plannedStartMin: toMin(stop.startTime),
    adjustedStartMin: null,
    adjustedEndMin: null,
    deltaMinutes: 0
  }));

  const setEntry = (index: number, start: number, end: number, status: ScheduleStatus): void => {
    const planned = entries[index].plannedStartMin;
    entries[index].adjustedStartMin = start;
    entries[index].adjustedEndMin = end;
    entries[index].deltaMinutes = planned != null ? start - planned : 0;
    entries[index].status = status;
  };

  // Visited stops are anchored to when the traveller actually arrived (and, when
  // known, when they actually left).
  for (let i = 0; i < lastVisitedIndex; i++) {
    const arrival = actualArrival(stops[i].id) ?? entries[i].plannedStartMin ?? nowMin;
    const depart = explicitDeparture(stops[i].id) ?? arrival + stops[i].estimatedDurationMinutes;
    setEntry(i, arrival, depart, "done");
  }

  let prevDepart = Number.NaN;
  let startIndex = 0;

  if (lastVisitedIndex >= 0) {
    const stop = stops[lastVisitedIndex];
    const arrival = actualArrival(stop.id) ?? entries[lastVisitedIndex].plannedStartMin ?? nowMin;
    const departedExplicitly = explicitDeparture(stop.id);
    let depart: number;
    let status: ScheduleStatus;
    if (departedExplicitly != null) {
      // The traveller said they've left — project the rest of the day from then.
      depart = departedExplicitly;
      status = "done";
    } else {
      // Still inside the planned stay → currently here; lingering past it → push the
      // departure to "now" so the rest of the day reflects the real delay.
      depart = arrival + stop.estimatedDurationMinutes;
      status = nowMin < depart ? "current" : "done";
      if (nowMin > depart) depart = nowMin;
    }
    setEntry(lastVisitedIndex, arrival, depart, status);
    prevDepart = depart;
    startIndex = lastVisitedIndex + 1;
  }

  for (let i = startIndex; i < stops.length; i++) {
    const stop = stops[i];
    let arrival: number;
    if (i === 0 && lastVisitedIndex < 0) {
      // Day not started yet: keep the plan, but if we're already past the planned
      // start the first stop is delayed to now.
      const planned = entries[0].plannedStartMin;
      arrival = planned != null ? Math.max(nowMin, planned) : nowMin;
    } else {
      arrival = prevDepart + (travelInto.get(stop.id) ?? 0);
    }
    const end = arrival + stop.estimatedDurationMinutes;
    setEntry(i, arrival, end, "upcoming");
    prevDepart = end;
  }

  const firstUpcoming = entries.find((entry) => entry.status === "upcoming");
  const shiftMinutes = firstUpcoming?.deltaMinutes ?? entries[entries.length - 1]?.deltaMinutes ?? 0;

  const lastStop = stops[stops.length - 1];
  const plannedEndMin = lastStop
    ? toMin(lastStop.endTime) ?? ((toMin(lastStop.startTime) ?? 0) + lastStop.estimatedDurationMinutes)
    : null;
  const projectedEndMin = entries[entries.length - 1]?.adjustedEndMin ?? null;
  const overrunMinutes =
    plannedEndMin != null && projectedEndMin != null ? Math.max(0, projectedEndMin - plannedEndMin) : 0;

  return { entries, shiftMinutes, overrunMinutes, projectedEndMin, plannedEndMin };
};
