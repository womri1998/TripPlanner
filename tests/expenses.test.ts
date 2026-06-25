import { describe, expect, it } from "vitest";
import { computeExpenses } from "@tripplanner/core/expenses";
import { tripPlanSchema } from "@tripplanner/core/schemas";

const now = new Date().toISOString();

const planWith = (todos: unknown[]) =>
  tripPlanSchema.parse({
    id: "t",
    title: "Trip",
    destination: "X",
    summary: "",
    assumptions: [],
    globalWarnings: [],
    alternatives: [],
    currency: { home: "USD", rates: { USD: 1 } },
    days: [{ dayNumber: 1, title: "D1", summary: "", stops: [], routeSegments: [], totalActivityMinutes: 0, totalTransitMinutes: 0, warnings: [] }],
    todos,
    createdAt: now,
    updatedAt: now
  });

describe("computeExpenses with bookings (todos)", () => {
  it("counts flights/lodging/insurance todos and avoids double-counting activity & reservation", () => {
    const expenses = computeExpenses(planWith([
      { id: "a", category: "transport", title: "Flight", cost: { amount: 200, currency: "USD" } },
      { id: "b", category: "lodging", title: "Hotel", relatedDayNumber: 1, cost: { amount: 500, currency: "USD" } },
      { id: "c", category: "insurance", title: "Insurance", cost: { amount: 50, currency: "USD" } },
      { id: "d", category: "activity", title: "Museum ticket (also a priced stop)", cost: { amount: 30, currency: "USD" } },
      { id: "e", category: "reservation", title: "Dinner (also a meal)", cost: { amount: 80, currency: "USD" } },
      { id: "f", category: "transport", title: "Cancelled", status: "not_required", cost: { amount: 999, currency: "USD" } }
    ]));

    expect(expenses.byCategory.transportation).toBe(200); // flight only; not_required excluded
    expect(expenses.byCategory.commodity).toBe(550); // hotel 500 + insurance 50
    expect(expenses.byCategory.attractions).toBe(0); // activity/reservation excluded (no double count)
    expect(expenses.byCategory.food).toBe(0);
    expect(expenses.total).toBe(750);
    expect(expenses.hasData).toBe(true);
  });

  it("places dated bookings on their day and keeps undated ones in totals only", () => {
    const expenses = computeExpenses(planWith([
      { id: "b", category: "lodging", title: "Hotel", relatedDayNumber: 1, cost: { amount: 500, currency: "USD" } },
      { id: "a", category: "transport", title: "Flight", cost: { amount: 200, currency: "USD" } }
    ]));
    expect(expenses.days[0].byCategory.commodity).toBe(500); // dated hotel shows on day 1
    expect(expenses.days[0].total).toBe(500); // undated flight not on the day
    expect(expenses.byCategory.transportation).toBe(200); // but is in the trip total
  });

  it("fills place-aware estimates when no concrete price exists", () => {
    const day = (dayNumber: number, stops: unknown[]) => ({ dayNumber, title: `D${dayNumber}`, summary: "", stops, routeSegments: [], totalActivityMinutes: 0, totalTransitMinutes: 0, warnings: [] });
    const stop = (id: string, name: string, category: string) => ({ id, name, category, description: "", estimatedDurationMinutes: 60 });
    const plan = tripPlanSchema.parse({
      id: "t", title: "Trip", destination: "X", summary: "", assumptions: [], globalWarnings: [], alternatives: [],
      currency: { home: "USD", rates: { USD: 1 } },
      days: [day(1, [stop("s1", "City Museum", "Museum"), stop("s2", "Old Temple", "Temple")]), day(2, [])],
      todos: [],
      createdAt: now,
      updatedAt: now
    });
    const expenses = computeExpenses(plan);
    expect(expenses.hasEstimates).toBe(true);
    expect(expenses.knownTotal).toBe(0); // nothing is a confirmed price
    expect(expenses.byCategory.attractions).toBe(17); // museum ~12 + temple ~5 (USD)
    expect(expenses.byCategory.commodity).toBeGreaterThan(0); // lodging + insurance estimates
    expect(expenses.estimatedByCategory.attractions).toBe(17);
    expect(expenses.total).toBe(expenses.estimatedTotal);
  });
});
