import { ActivityType, Money, TodoCategory, TripPlan } from "./schemas";
import { toHome } from "./money";
import { estimateSegmentHome, estimateStopHome, estimateTripBookingsHome } from "./estimates";

/**
 * Expense analytics. Real, known prices (stop entry costs + segment fares) are
 * bucketed into a handful of topics and rolled up per day, all converted to the
 * trip's home currency, so the UI can draw where the money goes and when.
 */

export type ExpenseCategory = "food" | "commodity" | "transportation" | "attractions" | "sports";

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "food",
  "commodity",
  "transportation",
  "attractions",
  "sports"
];

export const EXPENSE_META: Record<ExpenseCategory, { label: string; color: string }> = {
  food: { label: "Food & drink", color: "#db2777" },
  commodity: { label: "Commodities", color: "#d97706" },
  transportation: { label: "Transport", color: "#2563eb" },
  attractions: { label: "Attractions", color: "#7c3aed" },
  sports: { label: "Sports", color: "#16a34a" }
};

const ACTIVITY_TO_EXPENSE: Record<ActivityType, ExpenseCategory> = {
  food: "food",
  nightlife: "food",
  shopping: "commodity",
  transport: "transportation",
  sports: "sports",
  sightseeing: "attractions",
  culture: "attractions",
  nature: "attractions",
  experience: "attractions",
  relaxation: "attractions",
  lodging: "commodity",
  other: "attractions"
};

/**
 * Pre-trip bookings (todos) that carry real prices and should count toward the
 * budget. Only logistics/commodity categories are mapped: "activity" and
 * "reservation" todos usually mirror a priced itinerary stop or meal, so
 * counting them too would double-count. Anything not listed is ignored.
 */
const TODO_TO_EXPENSE: Partial<Record<TodoCategory, ExpenseCategory>> = {
  transport: "transportation",
  lodging: "commodity",
  insurance: "commodity",
  documents: "commodity",
  packing: "commodity",
  other: "commodity"
};

const zeroBuckets = (): Record<ExpenseCategory, number> => ({
  food: 0,
  commodity: 0,
  transportation: 0,
  attractions: 0,
  sports: 0
});

export type DayExpense = {
  dayNumber: number;
  date?: string;
  byCategory: Record<ExpenseCategory, number>;
  total: number;
};

export type TripExpenses = {
  /** Home currency code the amounts are expressed in, or null if no currency. */
  currency: string | null;
  days: DayExpense[];
  byCategory: Record<ExpenseCategory, number>;
  /** Total including estimates. */
  total: number;
  /** Portion of the total that is an estimate (vs. a confirmed price). */
  estimatedTotal: number;
  /** Confirmed (user-entered / concrete) portion of the total. */
  knownTotal: number;
  /** Estimated amount per category, for marking which figures are guesses. */
  estimatedByCategory: Record<ExpenseCategory, number>;
  hasEstimates: boolean;
  maxDayTotal: number;
  peakDayNumber: number | null;
  /** True when the trip carries any amounts (real or estimated) to break down. */
  hasData: boolean;
};

export const computeExpenses = (plan: TripPlan): TripExpenses => {
  const currency = plan.currency;
  const toHomeAmount = (money: Money): number | null => {
    const home = currency ? toHome(money, currency) : money.amount;
    return home === null || home === undefined ? null : home;
  };

  // Estimated (non-concrete) amounts, tracked separately so the UI can mark them.
  const estimatedByCategory = zeroBuckets();

  const days: DayExpense[] = plan.days.map((day) => {
    const byCategory = zeroBuckets();
    for (const stop of day.stops) {
      if (stop.estimatedCost) {
        const home = toHomeAmount(stop.estimatedCost);
        if (home !== null) byCategory[ACTIVITY_TO_EXPENSE[stop.activityType ?? "other"]] += home;
        continue;
      }
      const estimate = estimateStopHome(stop, currency);
      if (estimate) {
        const bucket = ACTIVITY_TO_EXPENSE[estimate.type];
        byCategory[bucket] += estimate.amountHome;
        estimatedByCategory[bucket] += estimate.amountHome;
      }
    }
    for (const segment of day.routeSegments) {
      if (segment.status === "unavailable") continue;
      if (segment.cost) {
        const home = toHomeAmount(segment.cost);
        if (home !== null) byCategory.transportation += home;
        continue;
      }
      const estimate = estimateSegmentHome(segment, currency);
      if (estimate !== null) {
        byCategory.transportation += estimate;
        estimatedByCategory.transportation += estimate;
      }
    }
    // Bookings tied to this day (user-entered todo prices).
    for (const todo of plan.todos) {
      if (todo.relatedDayNumber !== day.dayNumber || !todo.cost || todo.status === "not_required") continue;
      const bucket = TODO_TO_EXPENSE[todo.category];
      if (!bucket) continue;
      const home = toHomeAmount(todo.cost);
      if (home === null) continue;
      byCategory[bucket] += home;
    }
    const total = EXPENSE_CATEGORIES.reduce((sum, category) => sum + byCategory[category], 0);
    return { dayNumber: day.dayNumber, date: day.date, byCategory, total: Math.round(total) };
  });

  const byCategory = zeroBuckets();
  for (const day of days) {
    for (const category of EXPENSE_CATEGORIES) byCategory[category] += day.byCategory[category];
  }

  // Undated user-entered bookings — counted in the trip totals only.
  for (const todo of plan.todos) {
    if (todo.relatedDayNumber || !todo.cost || todo.status === "not_required") continue;
    const bucket = TODO_TO_EXPENSE[todo.category];
    if (!bucket) continue;
    const home = toHomeAmount(todo.cost);
    if (home === null) continue;
    byCategory[bucket] += home;
  }

  // Trip-level estimated bookings (lodging, insurance, car rental, flights).
  for (const booking of estimateTripBookingsHome(plan)) {
    byCategory[booking.category] += booking.amountHome;
    estimatedByCategory[booking.category] += booking.amountHome;
  }

  for (const category of EXPENSE_CATEGORIES) {
    byCategory[category] = Math.round(byCategory[category]);
    estimatedByCategory[category] = Math.round(estimatedByCategory[category]);
  }

  const total = Math.round(EXPENSE_CATEGORIES.reduce((sum, category) => sum + byCategory[category], 0));
  const estimatedTotal = Math.round(EXPENSE_CATEGORIES.reduce((sum, category) => sum + estimatedByCategory[category], 0));
  const peak = days.reduce<DayExpense | null>((max, day) => (!max || day.total > max.total ? day : max), null);

  return {
    currency: currency?.home ?? null,
    days,
    byCategory,
    estimatedTotal,
    knownTotal: Math.max(0, total - estimatedTotal),
    estimatedByCategory,
    hasEstimates: estimatedTotal > 0,
    total,
    maxDayTotal: days.reduce((max, day) => Math.max(max, day.total), 0),
    peakDayNumber: peak && peak.total > 0 ? peak.dayNumber : null,
    hasData: total > 0
  };
};
