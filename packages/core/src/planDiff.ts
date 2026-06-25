import { TripPlan } from "./schemas";
import { compareMetrics, MetricDelta, scoreTrip } from "./metrics";
import { computeExpenses } from "./expenses";

/**
 * A plain-language diff between two plan states, used by the version timeline and
 * change proposals so non-technical users can see what actually changed.
 */
export type PlanDiff = {
  dayDelta: number;
  stopDelta: number;
  /** Home-currency budget change (incl. estimates), or null when no currency. */
  costDelta: number | null;
  costCurrency: string | null;
  metricDeltas: MetricDelta[];
  /** Short human summary lines. */
  highlights: string[];
};

const stopCount = (plan: TripPlan): number => plan.days.reduce((sum, day) => sum + day.stops.length, 0);

export const summarizePlanDiff = (before: TripPlan, after: TripPlan): PlanDiff => {
  const dayDelta = after.days.length - before.days.length;
  const stopDelta = stopCount(after) - stopCount(before);
  const beforeExpenses = computeExpenses(before);
  const afterExpenses = computeExpenses(after);
  const costDelta = beforeExpenses.currency && afterExpenses.currency ? afterExpenses.total - beforeExpenses.total : null;
  const metricDeltas = compareMetrics(scoreTrip(before), scoreTrip(after));

  const highlights: string[] = [];
  if (dayDelta !== 0) highlights.push(`${dayDelta > 0 ? "+" : ""}${dayDelta} day${Math.abs(dayDelta) === 1 ? "" : "s"}`);
  if (stopDelta !== 0) highlights.push(`${stopDelta > 0 ? "+" : ""}${stopDelta} stop${Math.abs(stopDelta) === 1 ? "" : "s"}`);
  if (costDelta !== null && costDelta !== 0) highlights.push(`${costDelta > 0 ? "+" : ""}${Math.round(costDelta)} ${afterExpenses.currency} budget`);
  for (const delta of metricDeltas) {
    if (delta.direction !== "same") highlights.push(`${delta.dimension} ${delta.direction}`);
  }
  if (highlights.length === 0) highlights.push("Minor edits");

  return { dayDelta, stopDelta, costDelta, costCurrency: afterExpenses.currency, metricDeltas, highlights };
};
