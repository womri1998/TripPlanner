import { z } from "zod";
import { ItineraryDay, Stop, TravelMode, TripPlan } from "./schemas";
import { inferActivityType } from "./activityTypes";
import { haversineMeters, LatLng } from "./geo";

/**
 * Contextual nudges driven by where the traveller actually is and what they have
 * (and haven't) done. Deterministic rules in the spirit of constraintEngine.ts —
 * no AI — so they are predictable and unit-testable. AI phrasing can wrap these
 * later, but the *decision* to nudge lives here.
 */

export const nudgeSuggestionSchema = z.object({
  name: z.string(),
  mode: z.string().optional(),
  minutes: z.number().int().nonnegative().optional(),
  mapsUrl: z.string().optional()
});

export const nudgeSchema = z.object({
  id: z.string(),
  kind: z.enum(["skipped_meal", "next_stop"]),
  severity: z.enum(["info", "suggestion", "warning"]),
  title: z.string(),
  message: z.string(),
  dayNumber: z.number().int().positive().optional(),
  stopId: z.string().optional(),
  suggestion: nudgeSuggestionSchema.optional()
});

export type Nudge = z.infer<typeof nudgeSchema>;
export type NudgeSuggestion = z.infer<typeof nudgeSuggestionSchema>;

/** Nearest food options to suggest when a meal looks skipped. */
export type FoodSuggestion = {
  name: string;
  coordinates?: LatLng;
  mode?: TravelMode;
  minutes?: number;
  mapsUrl?: string;
};

export type BuildNudgesInput = {
  plan: TripPlan;
  visitedStopIds: string[];
  now: Date;
  /** Active day; defaults to the day whose date is today, else day 1. */
  dayNumber?: number;
  position?: LatLng;
  /** Optional live food candidates (from the Explore search) to recommend. */
  nearbyFood?: FoodSuggestion[];
};

type MealWindow = { type: "breakfast" | "lunch" | "dinner"; label: string; startMin: number; endMin: number };

const MEAL_WINDOWS: MealWindow[] = [
  { type: "breakfast", label: "breakfast", startMin: 7 * 60, endMin: 10 * 60 },
  { type: "lunch", label: "lunch", startMin: 12 * 60, endMin: 15 * 60 },
  { type: "dinner", label: "dinner", startMin: 18 * 60, endMin: 21 * 60 + 30 }
];

/** Minutes after a window closes during which a skipped meal is still worth flagging. */
const GRACE_MIN = 90;

const isFood = (stop: Stop): boolean => {
  const type = stop.activityType ?? inferActivityType(stop.category, stop.name);
  return type === "food" || type === "nightlife";
};

const formatDistance = (meters: number): string =>
  meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;

const activeDay = (plan: TripPlan, now: Date, dayNumber?: number): ItineraryDay | undefined => {
  if (dayNumber) return plan.days.find((day) => day.dayNumber === dayNumber);
  const today = now.toISOString().slice(0, 10);
  return plan.days.find((day) => day.date === today) ?? plan.days[0];
};

/** The meal window we're inside, or just past (within the grace period). */
const currentMeal = (nowMin: number): MealWindow | null => {
  let match: MealWindow | null = null;
  for (const window of MEAL_WINDOWS) {
    if (nowMin >= window.startMin && nowMin <= window.endMin + GRACE_MIN) match = window;
  }
  return match;
};

const skippedMealNudge = (
  day: ItineraryDay,
  meal: MealWindow,
  visited: Stop[],
  nearbyFood: FoodSuggestion[]
): Nudge | null => {
  const visitedFood = visited.filter(isFood);
  const visitedNonFood = visited.filter((stop) => !isFood(stop));
  if (visitedFood.length > 0 || visitedNonFood.length < 2) return null;

  const live = nearbyFood[0];
  const planned = day.mealSlots.find((slot) => slot.mealType === meal.type)?.options[0];
  const suggestion: NudgeSuggestion | undefined = live
    ? { name: live.name, mode: live.mode, minutes: live.minutes, mapsUrl: live.mapsUrl }
    : planned
      ? { name: planned.name, mapsUrl: planned.websiteUri }
      : undefined;

  const where = suggestion
    ? suggestion.minutes !== undefined
      ? ` ${suggestion.name} is about ${suggestion.minutes} min away.`
      : ` Try ${suggestion.name}.`
    : "";

  return {
    id: `skipped_meal-${day.dayNumber}-${meal.type}`,
    kind: "skipped_meal",
    severity: "suggestion",
    title: `Time for ${meal.label}`,
    message:
      `You've moved through ${visitedNonFood.length} stops without stopping to eat — ` +
      `it's past ${meal.label}.${where}`,
    dayNumber: day.dayNumber,
    suggestion
  };
};

const nextStopNudge = (day: ItineraryDay, visitedStopIds: Set<string>, position?: LatLng): Nudge | null => {
  const next = day.stops.find((stop) => !visitedStopIds.has(stop.id));
  if (!next) return null;
  const distance =
    position && next.coordinates ? ` · ${formatDistance(haversineMeters(position, next.coordinates))} away` : "";
  return {
    id: `next_stop-${day.dayNumber}-${next.id}`,
    kind: "next_stop",
    severity: "info",
    title: "Next up",
    message: `${next.name}${distance}`,
    dayNumber: day.dayNumber,
    stopId: next.id
  };
};

export const buildNudges = (input: BuildNudgesInput): Nudge[] => {
  const day = activeDay(input.plan, input.now, input.dayNumber);
  if (!day) return [];

  const visitedStopIds = new Set(input.visitedStopIds);
  const visited = day.stops.filter((stop) => visitedStopIds.has(stop.id));
  const nowMin = input.now.getHours() * 60 + input.now.getMinutes();

  const nudges: Nudge[] = [];

  const meal = currentMeal(nowMin);
  if (meal) {
    const nudge = skippedMealNudge(day, meal, visited, input.nearbyFood ?? []);
    if (nudge) nudges.push(nudge);
  }

  const next = nextStopNudge(day, visitedStopIds, input.position);
  if (next) nudges.push(next);

  return nudges;
};
