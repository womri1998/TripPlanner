import { TripPlan } from "./schemas";

const toDateOnly = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * Shift every dated day so the trip starts `startInDaysFromNow` days from today,
 * preserving the gaps between days. Used to present the (historically dated)
 * sample trip as an upcoming trip, so urgency and calendar sync read sensibly.
 */
export const rebasePlanDates = (plan: TripPlan, startInDaysFromNow = 42): TripPlan => {
  const times = plan.days
    .map((day) => day.date)
    .filter((date): date is string => Boolean(date))
    .map((date) => new Date(date).getTime())
    .filter((time) => !Number.isNaN(time))
    .sort((a, b) => a - b);
  if (!times.length) return plan;

  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + startInDaysFromNow).getTime();
  const offset = target - times[0];
  const shift = (iso?: string): string | undefined =>
    iso ? toDateOnly(new Date(iso).getTime() + offset) : iso;

  return {
    ...plan,
    days: plan.days.map((day) => ({ ...day, date: shift(day.date) }))
  };
};
