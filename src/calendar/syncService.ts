import { readStore, updateStore } from "../collaboration/store";
import { CalendarEventMap, diffEvents, nextEventMap, planToCalendarEvents } from "@tripplanner/core/calendar";
import { TripPlan } from "@tripplanner/core/schemas";
import { CalendarClientFactory, googleCalendarClient, refreshAccessToken } from "./googleCalendarClient";

/**
 * Two-way sync orchestration: refresh the user's token, diff the plan's events
 * against what was last synced for this (user, trip), then create/update/delete
 * exactly the changed events and persist the new id map. Idempotent — safe to
 * re-run after planning and on every edit.
 */

export type SyncSummary = {
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  total: number;
};

const DEFAULT_TIME_ZONE = process.env.CALENDAR_TIME_ZONE ?? "Asia/Tokyo";

export const isCalendarConnected = (userId: string): Promise<boolean> =>
  readStore((database) => database.calendarConnections.some((connection) => connection.userId === userId));

export const getCalendarStatus = (userId: string): Promise<{ connected: boolean; googleEmail?: string; updatedAt?: string }> =>
  readStore((database) => {
    const connection = database.calendarConnections.find((candidate) => candidate.userId === userId);
    return connection
      ? { connected: true, googleEmail: connection.googleEmail, updatedAt: connection.updatedAt }
      : { connected: false };
  });

export const disconnectCalendar = (userId: string): Promise<void> =>
  updateStore((database) => {
    database.calendarConnections = database.calendarConnections.filter((connection) => connection.userId !== userId);
  });

/** Injectable dependencies so the orchestration is offline-testable. */
export type SyncDeps = {
  clientFactory?: CalendarClientFactory;
  refresh?: (refreshToken: string) => Promise<{ accessToken: string; expiresAt: string }>;
};

/** Sync one user's calendar with a plan. Deps are injectable for tests. */
export const syncPlanForUser = async (
  userId: string,
  tripId: string,
  plan: TripPlan,
  deps: SyncDeps = {}
): Promise<SyncSummary> => {
  const refresh = deps.refresh ?? refreshAccessToken;
  const clientFactory = deps.clientFactory ?? googleCalendarClient;
  const connection = await readStore((database) => database.calendarConnections.find((candidate) => candidate.userId === userId));
  if (!connection) {
    throw Object.assign(new Error("Google Calendar is not connected for this user."), { status: 409, code: "CALENDAR_NOT_CONNECTED" });
  }

  const { accessToken, expiresAt } = await refresh(connection.refreshToken);
  await updateStore((database) => {
    const current = database.calendarConnections.find((candidate) => candidate.userId === userId);
    if (current) {
      current.accessToken = accessToken;
      current.accessTokenExpiresAt = expiresAt;
      current.updatedAt = new Date().toISOString();
    }
  });

  const client = clientFactory(accessToken, connection.calendarId, DEFAULT_TIME_ZONE);
  const previous: CalendarEventMap =
    (await readStore((database) => database.calendarEventMaps.find((map) => map.userId === userId && map.tripId === tripId)))?.events ?? {};

  const events = planToCalendarEvents(plan);
  const diff = diffEvents(previous, events);

  const createdIds: Record<string, string> = {};
  for (const event of diff.toCreate) createdIds[event.key] = await client.insert(event);
  for (const { event, eventId } of diff.toUpdate) await client.patch(eventId, event);
  for (const { eventId } of diff.toDelete) await client.remove(eventId);

  const map = nextEventMap(previous, diff, createdIds);
  await updateStore((database) => {
    const now = new Date().toISOString();
    const existing = database.calendarEventMaps.find((entry) => entry.userId === userId && entry.tripId === tripId);
    if (existing) {
      existing.events = map;
      existing.updatedAt = now;
    } else {
      database.calendarEventMaps.push({ userId, tripId, events: map, updatedAt: now });
    }
  });

  return {
    created: diff.toCreate.length,
    updated: diff.toUpdate.length,
    deleted: diff.toDelete.length,
    unchanged: diff.unchanged,
    total: events.length
  };
};

/** Sync the plan to every trip member who has connected their calendar. */
export const syncPlanForTrip = async (
  tripId: string,
  plan: TripPlan,
  deps: SyncDeps = {}
): Promise<Record<string, SyncSummary | { error: string }>> => {
  const connectedMembers = await readStore((database) => {
    const memberIds = database.memberships.filter((membership) => membership.tripId === tripId).map((membership) => membership.userId);
    return memberIds.filter((userId) => database.calendarConnections.some((connection) => connection.userId === userId));
  });

  const results: Record<string, SyncSummary | { error: string }> = {};
  for (const userId of connectedMembers) {
    try {
      results[userId] = await syncPlanForUser(userId, tripId, plan, deps);
    } catch (error) {
      results[userId] = { error: error instanceof Error ? error.message : String(error) };
    }
  }
  return results;
};
