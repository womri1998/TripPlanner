import { beforeEach, describe, expect, it } from "vitest";
import { CalendarEvent, CalendarEventMap, diffEvents, nextEventMap, planToCalendarEvents } from "@tripplanner/core/calendar";
import { japanTripPlan } from "../src/tools/sampleTrips/japanTrip";
import { CalendarClient } from "../src/calendar/googleCalendarClient";
import { syncPlanForUser } from "../src/calendar/syncService";
import { resetMemoryStore, updateStore } from "../src/collaboration/store";

const mapFromEvents = (events: CalendarEvent[]): CalendarEventMap =>
  Object.fromEntries(events.map((event) => [event.key, { eventId: event.key, hash: event.hash }]));

describe("calendar event model + diff", () => {
  it("turns a plan into timed events with unique keys", () => {
    const events = planToCalendarEvents(japanTripPlan);
    expect(events.length).toBeGreaterThan(20);
    expect(new Set(events.map((event) => event.key)).size).toBe(events.length);
    expect(events.every((event) => event.start < event.end || event.start === event.end)).toBe(true);
    expect(events.some((event) => event.key.startsWith("meal:"))).toBe(true);
  });

  it("creates everything against an empty calendar", () => {
    const events = planToCalendarEvents(japanTripPlan);
    const diff = diffEvents({}, events);
    expect(diff.toCreate.length).toBe(events.length);
    expect(diff.toUpdate.length).toBe(0);
    expect(diff.toDelete.length).toBe(0);
  });

  it("is a no-op when nothing changed", () => {
    const events = planToCalendarEvents(japanTripPlan);
    const diff = diffEvents(mapFromEvents(events), events);
    expect(diff.toCreate.length).toBe(0);
    expect(diff.toUpdate.length).toBe(0);
    expect(diff.toDelete.length).toBe(0);
    expect(diff.unchanged).toBe(events.length);
  });

  it("detects updates and deletions", () => {
    const events = planToCalendarEvents(japanTripPlan);
    const previous = mapFromEvents(events);
    // One event changed, one removed from the desired set.
    const next = events.slice(1).map((event, index) => (index === 0 ? { ...event, hash: "changed" } : event));
    const diff = diffEvents(previous, next);
    expect(diff.toUpdate.length).toBe(1);
    expect(diff.toDelete.length).toBe(1);
    expect(diff.toDelete[0].key).toBe(events[0].key);
  });

  it("rebuilds the id map after applying a diff", () => {
    const events = planToCalendarEvents(japanTripPlan);
    const diff = diffEvents({}, events);
    const createdIds = Object.fromEntries(diff.toCreate.map((event, index) => [event.key, `evt-${index}`]));
    const map = nextEventMap({}, diff, createdIds);
    expect(Object.keys(map).length).toBe(events.length);
    expect(map[events[0].key].eventId).toBe("evt-0");
  });
});

describe("two-way sync orchestration (offline, injected client)", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });

  const inserted: string[] = [];
  const patched: string[] = [];
  const removed: string[] = [];
  let counter = 0;

  const fakeClient: CalendarClient = {
    insert: async (event) => {
      inserted.push(event.key);
      counter += 1;
      return `evt-${counter}`;
    },
    patch: async (_eventId, event) => {
      patched.push(event.key);
    },
    remove: async (eventId) => {
      removed.push(eventId);
    }
  };

  const deps = {
    clientFactory: () => fakeClient,
    refresh: async () => ({ accessToken: "tok", expiresAt: new Date(Date.now() + 3_600_000).toISOString() })
  };

  const connect = async (userId: string): Promise<void> => {
    const now = new Date().toISOString();
    await updateStore((database) => {
      database.calendarConnections.push({
        userId,
        refreshToken: "refresh",
        calendarId: "primary",
        scope: "calendar.events",
        connectedAt: now,
        updatedAt: now
      });
    });
  };

  it("creates on first sync, no-ops on the second, deletes on removal", async () => {
    inserted.length = 0;
    patched.length = 0;
    removed.length = 0;
    counter = 0;
    await connect("u1");

    const first = await syncPlanForUser("u1", japanTripPlan.id, japanTripPlan, deps);
    expect(first.created).toBe(first.total);
    expect(first.updated).toBe(0);
    expect(first.deleted).toBe(0);
    expect(inserted.length).toBe(first.total);

    const second = await syncPlanForUser("u1", japanTripPlan.id, japanTripPlan, deps);
    expect(second.created).toBe(0);
    expect(second.unchanged).toBe(second.total);

    // Drop the last day → its events should be deleted.
    const shorter = { ...japanTripPlan, days: japanTripPlan.days.slice(0, -1) };
    const third = await syncPlanForUser("u1", japanTripPlan.id, shorter, deps);
    expect(third.deleted).toBeGreaterThan(0);
    expect(removed.length).toBe(third.deleted);
  });

  it("refuses to sync when the user has not connected", async () => {
    await expect(syncPlanForUser("nobody", japanTripPlan.id, japanTripPlan, deps)).rejects.toThrow(/not connected/i);
  });
});
