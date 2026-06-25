import { ItineraryDay, MealSlot, Stop, TripPlan } from "./schemas";

/**
 * Pure calendar model + diff engine. Converts a finished itinerary into a set
 * of calendar events with stable keys and content hashes, then diffs that set
 * against what was previously synced so we create / update / delete exactly the
 * events that changed — both right after planning and on every later edit.
 *
 * Datetimes are emitted as local "YYYY-MM-DDTHH:MM:SS" strings; the transport
 * layer attaches the calendar's time zone.
 */

export type CalendarEvent = {
  /** Stable identity across syncs (so edits update rather than duplicate). */
  key: string;
  summary: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  /** Content hash used for change detection. */
  hash: string;
};

/** Map from a stable event key to the Google event id + last-synced hash. */
export type CalendarEventMap = Record<string, { eventId: string; hash: string }>;

export type CalendarDiff = {
  toCreate: CalendarEvent[];
  toUpdate: Array<{ event: CalendarEvent; eventId: string }>;
  toDelete: Array<{ key: string; eventId: string }>;
  unchanged: number;
};

const pad = (value: number): string => String(value).padStart(2, "0");

const localIso = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`;

const composeDateTime = (date: string, time: string): string =>
  `${date}T${time.length === 5 ? `${time}:00` : time}`;

const addMinutes = (dateTime: string, minutes: number): string => {
  const date = new Date(dateTime);
  date.setMinutes(date.getMinutes() + minutes);
  return localIso(date);
};

const hashString = (input: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
};

const capitalize = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

const makeEvent = (
  key: string,
  summary: string,
  start: string,
  end: string,
  description?: string,
  location?: string
): CalendarEvent => ({
  key,
  summary,
  description,
  location,
  start,
  end,
  hash: hashString([summary, start, end, location ?? "", description ?? ""].join("|"))
});

const firstStartTime = (day: ItineraryDay): string | undefined =>
  day.stops.find((stop) => stop.startTime)?.startTime;

const stopDescription = (stop: Stop): string =>
  [stop.description, stop.reason, stop.estimatedCost ? `Est. ${stop.estimatedCost.amount} ${stop.estimatedCost.currency}` : null]
    .filter(Boolean)
    .join("\n\n");

const mealDescription = (slot: MealSlot): string =>
  slot.options
    .map((option, index) => `${index === 0 ? "★ " : "• "}${option.name}${option.cuisine ? ` (${option.cuisine})` : ""}${option.reason ? ` — ${option.reason}` : ""}`)
    .join("\n");

/** Build the full set of calendar events for a plan (timed stops + meal slots). */
export const planToCalendarEvents = (plan: TripPlan): CalendarEvent[] => {
  const events: CalendarEvent[] = [];
  for (const day of plan.days) {
    if (!day.date) continue;
    let cursor = composeDateTime(day.date, firstStartTime(day) ?? "09:00");
    day.stops.forEach((stop, index) => {
      const start = stop.startTime ? composeDateTime(day.date as string, stop.startTime) : cursor;
      const end = stop.endTime
        ? composeDateTime(day.date as string, stop.endTime)
        : addMinutes(start, stop.estimatedDurationMinutes);
      events.push(makeEvent(`stop:${stop.id}`, `${stop.name} · ${plan.destination}`, start, end, stopDescription(stop), stop.formattedAddress));
      const transit = day.routeSegments[index]?.durationMinutes ?? 0;
      cursor = addMinutes(end, transit);
    });
    for (const slot of day.mealSlots) {
      const time = slot.suggestedTime ?? (slot.mealType === "lunch" ? "12:30" : "19:30");
      const start = composeDateTime(day.date, time);
      const end = addMinutes(start, 75);
      const top = slot.options[0];
      const summary = `${capitalize(slot.mealType)}${top ? `: ${top.name}` : ""}`;
      events.push(makeEvent(`meal:${slot.id}`, summary, start, end, mealDescription(slot)));
    }
  }
  return events;
};

/** Diff the desired events against the previously-synced map. */
export const diffEvents = (previous: CalendarEventMap, next: CalendarEvent[]): CalendarDiff => {
  const nextKeys = new Set(next.map((event) => event.key));
  const toCreate: CalendarEvent[] = [];
  const toUpdate: Array<{ event: CalendarEvent; eventId: string }> = [];
  let unchanged = 0;

  for (const event of next) {
    const existing = previous[event.key];
    if (!existing) {
      toCreate.push(event);
    } else if (existing.hash !== event.hash) {
      toUpdate.push({ event, eventId: existing.eventId });
    } else {
      unchanged += 1;
    }
  }

  const toDelete = Object.entries(previous)
    .filter(([key]) => !nextKeys.has(key))
    .map(([key, value]) => ({ key, eventId: value.eventId }));

  return { toCreate, toUpdate, toDelete, unchanged };
};

/** Apply a diff (with the created events' new ids) to produce the next map. */
export const nextEventMap = (
  previous: CalendarEventMap,
  diff: CalendarDiff,
  createdIds: Record<string, string>
): CalendarEventMap => {
  const map: CalendarEventMap = {};
  // Keep unchanged + updated (their keys remain in `next`).
  for (const [key, value] of Object.entries(previous)) {
    if (diff.toDelete.some((entry) => entry.key === key)) continue;
    map[key] = value;
  }
  for (const { event, eventId } of diff.toUpdate) {
    map[event.key] = { eventId, hash: event.hash };
  }
  for (const event of diff.toCreate) {
    const eventId = createdIds[event.key];
    if (eventId) map[event.key] = { eventId, hash: event.hash };
  }
  return map;
};
