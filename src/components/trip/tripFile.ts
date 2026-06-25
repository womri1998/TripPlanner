import { TripPlan, tripPlanSchema } from "@tripplanner/core/schemas";

const slugify = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "trip";

/** Download a plan as a validated, re-importable JSON file. */
export const downloadTripJson = (plan: TripPlan): void => {
  const blob = new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${slugify(plan.title || plan.destination)}.tripplan.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

/** Parse + validate an uploaded itinerary file, throwing a friendly error on failure. */
export const parseTripFile = (text: string): TripPlan => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }
  const result = tripPlanSchema.safeParse(raw);
  if (!result.success) throw new Error("That file isn't a TripPlanner itinerary.");
  return result.data;
};
