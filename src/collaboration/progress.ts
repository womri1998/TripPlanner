import { TripPlan } from "@tripplanner/core/schemas";
import { applyVisitOverrides, attachDepartures, inferVisits, TrailPoint, trailPointSchema, Visit, VisitTarget } from "@tripplanner/core/progress";
import { buildNudges, Nudge } from "@tripplanner/core/nudges";
import { Database, readStore, TripProgressRecord, updateStore } from "./store";

/**
 * Per-member trip progress: append the GPS trail, re-derive visited stops, and
 * compute contextual nudges. The plan is never mutated — visits live in their own
 * record (one per member per trip).
 */

/** Keep the persisted trail bounded; older fixes are decimated, recent ones kept. */
const MAX_TRAIL_POINTS = 1000;

export type ProgressView = {
  visits: Visit[];
  visitedStopIds: string[];
  nudges: Nudge[];
  trailPoints: number;
  updatedAt: string;
};

const requireMembership = (database: Database, tripId: string, userId: string): void => {
  const member = database.memberships.find((candidate) => candidate.tripId === tripId && candidate.userId === userId);
  if (!member) throw Object.assign(new Error("You are not a member of this trip."), { status: 403, code: "NOT_A_MEMBER" });
};

const planOf = (database: Database, tripId: string): TripPlan | undefined =>
  database.trips.find((trip) => trip.id === tripId)?.plan;

const targetsOf = (plan?: TripPlan): VisitTarget[] =>
  (plan?.days ?? []).flatMap((day) =>
    day.stops
      .filter((stop): stop is typeof stop & { coordinates: { lat: number; lng: number } } => Boolean(stop.coordinates))
      .map((stop) => ({ stopId: stop.id, dayNumber: day.dayNumber, coordinates: stop.coordinates }))
  );

const ensureRecord = (database: Database, tripId: string, userId: string): TripProgressRecord => {
  let record = database.tripProgress.find((candidate) => candidate.tripId === tripId && candidate.userId === userId);
  if (!record) {
    record = { tripId, userId, trail: [], visits: [], overrides: {}, departures: {}, updatedAt: new Date().toISOString() };
    database.tripProgress.push(record);
  }
  if (!record.departures) record.departures = {};
  return record;
};

/** Re-derive visits from the trail + manual overrides + departures, and refresh the cache. */
const recompute = (record: TripProgressRecord, plan?: TripPlan): Visit[] => {
  const targets = targetsOf(plan);
  const inferred = inferVisits(targets, record.trail as TrailPoint[]);
  const visits = attachDepartures(applyVisitOverrides(inferred, record.overrides, targets), record.departures ?? {});
  record.visits = visits;
  return visits;
};

const view = (record: TripProgressRecord, plan: TripPlan | undefined, now: Date): ProgressView => {
  const visitedStopIds = record.visits.map((visit) => visit.stopId);
  const nudges = plan ? buildNudges({ plan, visitedStopIds, now }) : [];
  return {
    visits: record.visits,
    visitedStopIds,
    nudges,
    trailPoints: record.trail.length,
    updatedAt: record.updatedAt
  };
};

export const getProgress = async (userId: string, tripId: string): Promise<ProgressView> =>
  readStore((database) => {
    requireMembership(database, tripId, userId);
    const record = database.tripProgress.find((candidate) => candidate.tripId === tripId && candidate.userId === userId);
    const plan = planOf(database, tripId);
    if (!record) return { visits: [], visitedStopIds: [], nudges: [], trailPoints: 0, updatedAt: new Date(0).toISOString() };
    return view(record, plan, new Date());
  });

export const recordTrail = async (userId: string, tripId: string, pointsInput: unknown): Promise<ProgressView> =>
  updateStore((database) => {
    requireMembership(database, tripId, userId);
    const points: TrailPoint[] = trailPointSchema.array().parse(pointsInput ?? []);
    const record = ensureRecord(database, tripId, userId);
    record.trail = [...record.trail, ...points].slice(-MAX_TRAIL_POINTS);
    recompute(record, planOf(database, tripId));
    record.updatedAt = new Date().toISOString();
    return view(record, planOf(database, tripId), new Date());
  });

export const setVisited = async (
  userId: string,
  tripId: string,
  stopId: string,
  visited: boolean
): Promise<ProgressView> =>
  updateStore((database) => {
    requireMembership(database, tripId, userId);
    const record = ensureRecord(database, tripId, userId);
    record.overrides = { ...record.overrides, [stopId]: visited };
    if (!visited) delete record.departures[stopId];
    recompute(record, planOf(database, tripId));
    record.updatedAt = new Date().toISOString();
    return view(record, planOf(database, tripId), new Date());
  });

/** Record an explicit departure ("I'm leaving now") — also confirms the visit. */
export const departNow = async (
  userId: string,
  tripId: string,
  stopId: string,
  departedAt?: string
): Promise<ProgressView> =>
  updateStore((database) => {
    requireMembership(database, tripId, userId);
    const record = ensureRecord(database, tripId, userId);
    record.overrides = { ...record.overrides, [stopId]: true };
    record.departures = { ...record.departures, [stopId]: departedAt ?? new Date().toISOString() };
    recompute(record, planOf(database, tripId));
    record.updatedAt = new Date().toISOString();
    return view(record, planOf(database, tripId), new Date());
  });
