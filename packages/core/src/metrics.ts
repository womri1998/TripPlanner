import { ItineraryDay, RouteSegment, Stop, TravelMode, TripCurrency, TripPlan } from "./schemas";
import { toHome } from "./money";

/**
 * Difficulty & density model.
 *
 * Nothing in the planner stores "how hard is this trip" — these are *derived*
 * scores computed from the data we already have (distance, duration, mode, stop
 * counts, cost levels, the day window). Every score is a 0-100 intensity on a
 * single human dimension so the UI can draw comparable bars and so two routes
 * can be diffed dimension-by-dimension.
 *
 * All thresholds live in CAPS/SPEEDS/MODE_COST so they are easy to tune; the
 * functions are pure and SDK-free so they unit-test cleanly.
 */

export type MetricDimension = "physical" | "mental" | "driving" | "cost" | "density";

export type MetricLevel = "low" | "moderate" | "high" | "intense";

export type ScoredMetric = {
  /** 0-100 intensity. */
  score: number;
  level: MetricLevel;
};

export type SegmentMetrics = {
  segmentId: string;
  mode: TravelMode;
  distanceKm: number;
  durationMinutes: number;
  physical: ScoredMetric;
  mental: ScoredMetric;
  driving: ScoredMetric;
  cost: ScoredMetric;
  /** Estimated per-person money cost for the leg, in generic currency units. */
  costEstimate: number;
  /** Single combined intensity for quick ranking of legs. */
  load: ScoredMetric;
};

export type DayMetrics = {
  dayNumber: number;
  physical: ScoredMetric;
  mental: ScoredMetric;
  driving: ScoredMetric;
  cost: ScoredMetric;
  density: ScoredMetric;
  load: ScoredMetric;
  totals: {
    walkKm: number;
    driveKm: number;
    transitMinutes: number;
    activityMinutes: number;
    committedMinutes: number;
    windowMinutes: number;
    costEstimate: number;
    /** Sum of real, known prices for the day, in the trip's home currency. Null when no real amounts are present. */
    moneyHome: number | null;
    stops: number;
    modeSwitches: number;
  };
  /** Short human explanations of the biggest contributors. */
  reasons: string[];
};

export type TripMetrics = {
  physical: ScoredMetric;
  mental: ScoredMetric;
  driving: ScoredMetric;
  cost: ScoredMetric;
  density: ScoredMetric;
  load: ScoredMetric;
  totals: {
    days: number;
    walkKm: number;
    driveKm: number;
    transitMinutes: number;
    costEstimate: number;
    /** Sum of real, known prices across the trip, in the home currency. Null when none are present. */
    moneyHome: number | null;
    /** The home currency code the moneyHome total is expressed in, when known. */
    homeCurrency: string | null;
    stops: number;
  };
  /** Day number of the most demanding day, for "watch out for day N" hints. */
  peakDayNumber: number | null;
};

export type MetricDelta = {
  dimension: MetricDimension;
  before: number;
  after: number;
  delta: number;
  direction: "easier" | "harder" | "same";
};

// --- Tunable constants -----------------------------------------------------

const SPEEDS_KMH: Record<TravelMode, number> = {
  walking: 4.8,
  bicycling: 15,
  car: 30,
  public_transport: 20,
  unknown: 18
};

/** Values at which a single dimension reaches 100 (saturation). */
const CAPS = {
  segmentWalkKm: 6,
  segmentDriveMinutes: 90,
  segmentDriveKm: 80,
  segmentCost: 40,
  dayWalkKm: 8,
  dayActivityHours: 8,
  dayDriveMinutes: 150,
  dayDriveKm: 130,
  dayCost: 160,
  defaultWindowMinutes: 720
};

/** Rough per-person money model so cost is comparable across modes. */
const MODE_COST = {
  transitBase: 2.5,
  transitPerKm: 0.12,
  carParkingBase: 3,
  carPerKm: 0.45,
  bikeBase: 1,
  unknownPerKm: 0.1
};

const STOP_COST: Record<string, number> = {
  free: 0,
  low: 8,
  medium: 20,
  high: 45,
  unknown: 12
};

// --- Small helpers ---------------------------------------------------------

const clamp100 = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));

export const metricLevel = (score: number): MetricLevel =>
  score < 25 ? "low" : score < 50 ? "moderate" : score < 75 ? "high" : "intense";

const scored = (raw: number): ScoredMetric => {
  const score = clamp100(raw);
  return { score, level: metricLevel(score) };
};

const distanceKmOf = (segment: RouteSegment): number => {
  if (typeof segment.distanceKm === "number" && segment.distanceKm > 0) return segment.distanceKm;
  const speed = SPEEDS_KMH[segment.mode] ?? SPEEDS_KMH.unknown;
  return (segment.durationMinutes / 60) * speed;
};

const segmentCostMoney = (mode: TravelMode, km: number): number => {
  switch (mode) {
    case "walking":
      return 0;
    case "public_transport":
      return MODE_COST.transitBase + MODE_COST.transitPerKm * km;
    case "car":
      return MODE_COST.carParkingBase + MODE_COST.carPerKm * km;
    case "bicycling":
      return MODE_COST.bikeBase;
    default:
      return MODE_COST.unknownPerKm * km;
  }
};

// --- Segment scoring -------------------------------------------------------

export const scoreSegment = (segment: RouteSegment): SegmentMetrics => {
  const km = distanceKmOf(segment);
  const minutes = segment.durationMinutes;
  const mode = segment.mode;

  // Physical: only self-powered travel is taxing; a drive/transit leg costs the
  // body little beyond the short walk to and from the vehicle.
  const effortKm = mode === "walking" ? km : mode === "bicycling" ? km * 0.45 : 0.2;
  const physical = scored((effortKm / CAPS.segmentWalkKm) * 100);

  // Mental: cognitive/navigation load. Transit (timetables, transfers) is the
  // most draining per minute, then driving (parking, attention), then cycling.
  const mentalBase =
    mode === "public_transport" ? 52 : mode === "car" ? 40 : mode === "bicycling" ? 34 : mode === "walking" ? 12 : 25;
  const durationDrain = Math.min(35, minutes / 3);
  const transitTransfers = mode === "public_transport" ? Math.floor(minutes / 35) * 12 : 0;
  const mental = scored(mentalBase + durationDrain + Math.min(24, transitTransfers));

  // Driving: car only.
  const driving =
    mode === "car"
      ? scored(Math.max(minutes / CAPS.segmentDriveMinutes, km / CAPS.segmentDriveKm) * 100)
      : scored(0);

  const costEstimate = segmentCostMoney(mode, km);
  const cost = scored((costEstimate / CAPS.segmentCost) * 100);

  const load = scored(
    physical.score * 0.3 + mental.score * 0.3 + driving.score * 0.2 + cost.score * 0.2
  );

  return {
    segmentId: segment.id,
    mode,
    distanceKm: Math.round(km * 10) / 10,
    durationMinutes: minutes,
    physical,
    mental,
    driving,
    cost,
    costEstimate: Math.round(costEstimate * 100) / 100,
    load
  };
};

// --- Day scoring -----------------------------------------------------------

const timeToMinutes = (hhmm?: string): number | null => {
  if (!hhmm) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

const dayWindowMinutes = (stops: Stop[]): number => {
  const starts = stops.map((s) => timeToMinutes(s.startTime)).filter((n): n is number => n !== null);
  const ends = stops.map((s) => timeToMinutes(s.endTime)).filter((n): n is number => n !== null);
  if (starts.length && ends.length) {
    const span = Math.max(...ends) - Math.min(...starts);
    if (span > 60) return span;
  }
  return CAPS.defaultWindowMinutes;
};

const stopCostMoney = (stop: Stop): number => STOP_COST[stop.costLevel ?? "unknown"] ?? STOP_COST.unknown;

/**
 * Sum the real, known prices on a day (stop entry fees + segment fares),
 * converted to the trip's home currency. Returns null when nothing on the day
 * carries a concrete amount, so the UI can fall back to the bucket estimate.
 */
const realMoneyHome = (day: ItineraryDay, currency?: TripCurrency): number | null => {
  if (!currency) return null;
  let total = 0;
  let found = false;
  for (const stop of day.stops) {
    if (stop.estimatedCost) {
      const home = toHome(stop.estimatedCost, currency);
      if (home !== null) {
        total += home;
        found = true;
      }
    }
  }
  for (const segment of day.routeSegments) {
    if (segment.status !== "unavailable" && segment.cost) {
      const home = toHome(segment.cost, currency);
      if (home !== null) {
        total += home;
        found = true;
      }
    }
  }
  return found ? Math.round(total) : null;
};

export const scoreDay = (day: ItineraryDay, currency?: TripCurrency): DayMetrics => {
  const available = day.routeSegments.filter((s) => s.status !== "unavailable");
  const segMetrics = available.map(scoreSegment);

  const walkKm = available.reduce((sum, s) => (s.mode === "walking" ? sum + distanceKmOf(s) : sum), 0);
  const driveSegments = available.filter((s) => s.mode === "car");
  const driveKm = driveSegments.reduce((sum, s) => sum + distanceKmOf(s), 0);
  const driveMinutes = driveSegments.reduce((sum, s) => sum + s.durationMinutes, 0);
  const transitMinutes = day.totalTransitMinutes;
  const activityMinutes = day.stops.reduce((sum, s) => sum + s.estimatedDurationMinutes, 0);
  const committedMinutes = activityMinutes + transitMinutes;
  const windowMinutes = dayWindowMinutes(day.stops);

  const modeSwitches = available.reduce(
    (count, seg, index) => (index > 0 && seg.mode !== available[index - 1].mode ? count + 1 : count),
    0
  );

  // Physical: walking distance dominates, hours on foot/standing add the rest.
  const activityHours = activityMinutes / 60;
  const physical = scored(
    (walkKm / CAPS.dayWalkKm) * 60 + (activityHours / CAPS.dayActivityHours) * 40
  );

  // Mental: decision points (stops), mode switches, transit complexity, and how
  // far the day is pushed past a relaxed window.
  const stopsComp = Math.min(30, day.stops.length * 5);
  const switchComp = Math.min(20, modeSwitches * 7);
  const transitComp = Math.min(25, transitMinutes / 8);
  const pressureComp = Math.min(25, Math.max(0, (committedMinutes - windowMinutes * 0.7) / windowMinutes) * 60);
  const mental = scored(stopsComp + switchComp + transitComp + pressureComp);

  const driving = scored(Math.max(driveMinutes / CAPS.dayDriveMinutes, driveKm / CAPS.dayDriveKm) * 100);

  const transportCost = segMetrics.reduce((sum, s) => sum + s.costEstimate, 0);
  const activityCost = day.stops.reduce((sum, s) => sum + stopCostMoney(s), 0);
  const costEstimate = transportCost + activityCost;
  const cost = scored((costEstimate / CAPS.dayCost) * 100);

  const density = scored((committedMinutes / windowMinutes) * 100);

  const load = scored(
    physical.score * 0.25 +
      mental.score * 0.25 +
      driving.score * 0.15 +
      cost.score * 0.1 +
      density.score * 0.25
  );

  const reasons = buildDayReasons({
    walkKm,
    driveKm,
    driveMinutes,
    transitMinutes,
    stops: day.stops.length,
    modeSwitches,
    committedMinutes,
    windowMinutes,
    costEstimate,
    density: density.score
  });

  return {
    dayNumber: day.dayNumber,
    physical,
    mental,
    driving,
    cost,
    density,
    load,
    totals: {
      walkKm: Math.round(walkKm * 10) / 10,
      driveKm: Math.round(driveKm * 10) / 10,
      transitMinutes,
      activityMinutes,
      committedMinutes,
      windowMinutes,
      costEstimate: Math.round(costEstimate),
      moneyHome: realMoneyHome(day, currency),
      stops: day.stops.length,
      modeSwitches
    },
    reasons
  };
};

const buildDayReasons = (t: {
  walkKm: number;
  driveKm: number;
  driveMinutes: number;
  transitMinutes: number;
  stops: number;
  modeSwitches: number;
  committedMinutes: number;
  windowMinutes: number;
  costEstimate: number;
  density: number;
}): string[] => {
  const reasons: string[] = [];
  if (t.walkKm >= 5) reasons.push(`${t.walkKm.toFixed(1)} km on foot`);
  if (t.driveMinutes >= 45) reasons.push(`${Math.round(t.driveMinutes)} min driving (${t.driveKm.toFixed(0)} km)`);
  if (t.transitMinutes >= 60) reasons.push(`${t.transitMinutes} min on transit`);
  if (t.modeSwitches >= 3) reasons.push(`${t.modeSwitches} transport switches`);
  if (t.stops >= 6) reasons.push(`${t.stops} stops to coordinate`);
  if (t.density >= 75) reasons.push(`${Math.round((t.committedMinutes / t.windowMinutes) * 100)}% of the day committed`);
  if (t.costEstimate >= 80) reasons.push(`~${Math.round(t.costEstimate)} per person`);
  if (reasons.length === 0) reasons.push("Comfortable, well-spaced day");
  return reasons;
};

// --- Trip scoring ----------------------------------------------------------

const averageScore = (days: DayMetrics[], pick: (d: DayMetrics) => ScoredMetric): ScoredMetric => {
  if (days.length === 0) return scored(0);
  return scored(days.reduce((sum, d) => sum + pick(d).score, 0) / days.length);
};

export const scoreTrip = (plan: TripPlan): TripMetrics => {
  const days = plan.days.map((day) => scoreDay(day, plan.currency));
  const peak = days.reduce<DayMetrics | null>((max, d) => (!max || d.load.score > max.load.score ? d : max), null);

  const dayMoney = days.map((d) => d.totals.moneyHome).filter((value): value is number => value !== null);
  const moneyHome = dayMoney.length ? Math.round(dayMoney.reduce((s, v) => s + v, 0)) : null;

  return {
    physical: averageScore(days, (d) => d.physical),
    mental: averageScore(days, (d) => d.mental),
    driving: averageScore(days, (d) => d.driving),
    cost: averageScore(days, (d) => d.cost),
    density: averageScore(days, (d) => d.density),
    load: averageScore(days, (d) => d.load),
    totals: {
      days: days.length,
      walkKm: Math.round(days.reduce((s, d) => s + d.totals.walkKm, 0) * 10) / 10,
      driveKm: Math.round(days.reduce((s, d) => s + d.totals.driveKm, 0) * 10) / 10,
      transitMinutes: days.reduce((s, d) => s + d.totals.transitMinutes, 0),
      costEstimate: days.reduce((s, d) => s + d.totals.costEstimate, 0),
      moneyHome,
      homeCurrency: plan.currency?.home ?? null,
      stops: days.reduce((s, d) => s + d.totals.stops, 0)
    },
    peakDayNumber: peak?.dayNumber ?? null
  };
};

// --- Comparison ------------------------------------------------------------

const DIMENSIONS: MetricDimension[] = ["physical", "mental", "driving", "cost", "density"];

type DimensionCarrier = { [K in MetricDimension]: ScoredMetric };

/** Diff two scored objects (days or trips) dimension-by-dimension. */
export const compareMetrics = (before: DimensionCarrier, after: DimensionCarrier): MetricDelta[] =>
  DIMENSIONS.map((dimension) => {
    const b = before[dimension].score;
    const a = after[dimension].score;
    const delta = a - b;
    return {
      dimension,
      before: b,
      after: a,
      delta,
      direction: delta < -2 ? "easier" : delta > 2 ? "harder" : "same"
    };
  });

export const METRIC_LABELS: Record<MetricDimension, string> = {
  physical: "Physical",
  mental: "Mental",
  driving: "Driving",
  cost: "Cost",
  density: "Density"
};
