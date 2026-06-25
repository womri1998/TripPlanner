import { tripOrchestrator } from "../orchestrator/tripOrchestrator";
import { TripPlan } from "@tripplanner/core/schemas";
import { notifyTripMembers } from "./notifications";
import { requireMembership, requireRole } from "./service";
import { readStore, updateStore } from "./store";

export type WeatherRefreshResult = {
  changed: boolean;
  changedDays: number[];
  newlyAtRiskDays: number[];
};

/**
 * Keep a trip's weather honest as the trip nears: re-fetch forecasts for days
 * that have entered the forecast window, persist the re-evaluated plan, and
 * notify members of any day that newly looks bad for its outdoor plans. Done in
 * three phases — read+authorize, async fetch, write — because the weather call is
 * network I/O and `updateStore` runs synchronously. Best-effort and idempotent:
 * once a day is upgraded to a forecast it's no longer stale, so this won't loop.
 */
export const refreshTripWeather = async (userId: string, tripId: string): Promise<WeatherRefreshResult> => {
  const plan = await readStore((database): TripPlan => {
    requireRole(requireMembership(database, tripId, userId), ["owner", "editor"]);
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    if (!trip.plan) throw Object.assign(new Error("Trip has no plan to refresh."), { status: 400 });
    return trip.plan;
  });

  const result = await tripOrchestrator.refreshWeather(plan);
  if (!result.changedDays.length) return { changed: false, changedDays: [], newlyAtRiskDays: [] };

  return updateStore((database) => {
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    trip.plan = result.plan;
    trip.updatedAt = new Date().toISOString();
    if (result.newlyAtRiskDays.length) {
      const days = result.newlyAtRiskDays.join(", ");
      notifyTripMembers(database, {
        tripId,
        type: "weather_alert",
        title: `Weather update for “${trip.title}”`,
        body: `The forecast now looks rough for outdoor plans on Day ${days}. Consider rain-proofing the day.`,
        url: `/trips/${tripId}/activities`
      });
    }
    return { changed: true, changedDays: result.changedDays, newlyAtRiskDays: result.newlyAtRiskDays };
  });
};
