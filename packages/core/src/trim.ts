import { ItineraryDay, RouteSegment, Stop, TripPlan } from "./schemas";
import { Visit } from "./progress";
import { adjustDaySchedule, formatClock } from "./schedule";
import { scorePlace } from "./placeScore";

/**
 * Time-budget rescue for a day that is running over. When the live schedule shows
 * the day finishing past its planned end, this proposes deterministic ways to claw
 * the time back — skip an unvisited stop, or shorten the remaining stays — each as
 * a ready-to-apply TripPlan with its new projected finish. No AI and no network:
 * it complements the orchestrator's `lighterDay` (a server/LLM regeneration) with
 * an instant, predictable edit the traveller can apply on the spot.
 */

export type TrimOption = {
  id: string;
  kind: "skip" | "shorten";
  label: string;
  detail: string;
  savedMinutes: number;
  projectedEndMin: number | null;
  /** The full plan with this day trimmed, ready for applyPlan(). */
  nextPlan: TripPlan;
};

const recomputeTotals = (day: ItineraryDay): ItineraryDay => ({
  ...day,
  totalActivityMinutes: day.stops.reduce((sum, stop) => sum + stop.estimatedDurationMinutes, 0),
  totalTransitMinutes: day.routeSegments
    .filter((segment) => segment.status !== "unavailable")
    .reduce((sum, segment) => sum + segment.durationMinutes, 0)
});

const replaceDay = (plan: TripPlan, day: ItineraryDay): TripPlan => ({
  ...plan,
  days: plan.days.map((candidate) => (candidate.dayNumber === day.dayNumber ? recomputeTotals(day) : candidate)),
  updatedAt: new Date().toISOString()
});

/** Rebuild the leg chain between consecutive remaining stops, bridging gaps. */
const rebuildSegments = (day: ItineraryDay, stops: Stop[]): RouteSegment[] => {
  const out: RouteSegment[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    const existing = day.routeSegments.find(
      (segment) => segment.originStopId === a.id && segment.destinationStopId === b.id
    );
    if (existing) {
      out.push(existing);
      continue;
    }
    // a and b were separated by a removed stop — estimate a fallback bridge leg.
    const fromA = day.routeSegments.find((segment) => segment.originStopId === a.id);
    const intoB = day.routeSegments.find((segment) => segment.destinationStopId === b.id);
    out.push({
      id: `trim-${a.id}-${b.id}`,
      dayNumber: day.dayNumber,
      originStopId: a.id,
      destinationStopId: b.id,
      mode: fromA?.mode ?? intoB?.mode ?? "walking",
      durationMinutes: Math.max(fromA?.durationMinutes ?? 0, intoB?.durationMinutes ?? 0),
      status: "fallback"
    });
  }
  return out;
};

const skipStop = (plan: TripPlan, day: ItineraryDay, index: number): TripPlan => {
  const stops = day.stops.filter((_, i) => i !== index);
  return replaceDay(plan, { ...day, stops, routeSegments: rebuildSegments(day, stops) });
};

const shortenStays = (plan: TripPlan, day: ItineraryDay, visited: Set<string>, overrun: number): TripPlan => {
  const remaining = day.stops.filter((stop) => !visited.has(stop.id)).length;
  const cut = Math.ceil(overrun / Math.max(1, remaining));
  const stops = day.stops.map((stop) =>
    visited.has(stop.id) ? stop : { ...stop, estimatedDurationMinutes: Math.max(20, stop.estimatedDurationMinutes - cut) }
  );
  return replaceDay(plan, { ...day, stops });
};

const stopValue = (stop: Stop): number =>
  scorePlace({
    activityType: stop.activityType,
    category: stop.category,
    name: stop.name,
    rating: stop.rating,
    userRatingCount: stop.userRatingCount,
    costLevel: stop.costLevel,
    priceLevel: stop.priceLevel,
    estimatedDurationMinutes: stop.estimatedDurationMinutes
  }).fun.score;

const finishDetail = (saved: number, projectedEndMin: number | null): string =>
  `Saves ~${Math.round(saved)} min${projectedEndMin != null ? ` · finish ~${formatClock(projectedEndMin)}` : ""}`;

export const buildTrimOptions = ({
  plan,
  dayNumber,
  visits,
  now
}: {
  plan: TripPlan;
  dayNumber: number;
  visits: Visit[];
  now: Date;
}): TrimOption[] => {
  const day = plan.days.find((candidate) => candidate.dayNumber === dayNumber);
  if (!day) return [];

  const baseline = adjustDaySchedule({ day, visits, now });
  if (baseline.overrunMinutes <= 0) return [];
  const baseEnd = baseline.projectedEndMin ?? 0;

  const visited = new Set(visits.map((visit) => visit.stopId));

  // Candidate: skip one unvisited stop. Rank by clearing the overrun, then by the
  // least valuable stop, then by the most time saved.
  const skips = day.stops
    .map((stop, index) => ({ stop, index }))
    .filter(({ stop }) => !visited.has(stop.id))
    .map(({ stop, index }) => {
      const nextPlan = skipStop(plan, day, index);
      const nextDay = nextPlan.days.find((candidate) => candidate.dayNumber === dayNumber)!;
      const schedule = adjustDaySchedule({ day: nextDay, visits, now });
      return { stop, schedule, nextPlan, saved: baseEnd - (schedule.projectedEndMin ?? 0), value: stopValue(stop) };
    })
    .filter((candidate) => candidate.saved > 0)
    .sort((a, b) => {
      const clears = (a.schedule.overrunMinutes <= 0 ? 0 : 1) - (b.schedule.overrunMinutes <= 0 ? 0 : 1);
      if (clears !== 0) return clears;
      if (a.value !== b.value) return a.value - b.value;
      return b.saved - a.saved;
    });

  const options: TrimOption[] = skips.slice(0, 2).map((candidate) => ({
    id: `skip-${candidate.stop.id}`,
    kind: "skip",
    label: `Skip ${candidate.stop.name}`,
    detail: finishDetail(candidate.saved, candidate.schedule.projectedEndMin),
    savedMinutes: Math.round(candidate.saved),
    projectedEndMin: candidate.schedule.projectedEndMin,
    nextPlan: candidate.nextPlan
  }));

  // Candidate: shave the remaining stays to absorb the overrun without dropping anything.
  const remaining = day.stops.filter((stop) => !visited.has(stop.id)).length;
  if (remaining >= 2) {
    const nextPlan = shortenStays(plan, day, visited, baseline.overrunMinutes);
    const nextDay = nextPlan.days.find((candidate) => candidate.dayNumber === dayNumber)!;
    const schedule = adjustDaySchedule({ day: nextDay, visits, now });
    const saved = baseEnd - (schedule.projectedEndMin ?? 0);
    if (saved > 0) {
      options.push({
        id: "shorten",
        kind: "shorten",
        label: "Shorten remaining stays",
        detail: `Trims ~${Math.round(saved)} min across ${remaining} stops${schedule.projectedEndMin != null ? ` · finish ~${formatClock(schedule.projectedEndMin)}` : ""}`,
        savedMinutes: Math.round(saved),
        projectedEndMin: schedule.projectedEndMin,
        nextPlan
      });
    }
  }

  return options;
};
