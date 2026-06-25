"use client";

import { useMemo } from "react";
import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { ExpensePanel } from "@/src/components/ExpensePanel";
import { CategoryDonut } from "@/src/components/charts/CategoryDonut";
import { computeExpenses, EXPENSE_CATEGORIES, EXPENSE_META } from "@tripplanner/core/expenses";
import { formatAmount } from "@tripplanner/core/money";

export default function EconomyPage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  const plan = ws.plan;
  const expenses = useMemo(() => (plan ? computeExpenses(plan) : null), [plan]);

  if (!plan || !expenses) return null;

  const code = expenses.currency;
  const money = (value: number): string => (code ? formatAmount(value, code) : String(Math.round(value)));

  if (!expenses.hasData) {
    return (
      <section className="card empty-state">
        <span className="eyebrow">Economy</span>
        <h2>No concrete prices yet</h2>
        <p>This itinerary doesn’t carry real amounts to break down. Generate or refine the trip with budget details to populate the dashboard.</p>
      </section>
    );
  }

  return (
    <div className="economy-layout">
      <section className="card">
        <div className="section-heading"><div><span className="eyebrow">Budget at a glance</span><h3>Total spend by topic</h3></div><span className="expense-total">{money(expenses.total)} <small>pp</small></span></div>
        <CategoryDonut
          centerLabel="per person"
          formatValue={money}
          segments={EXPENSE_CATEGORIES.map((category) => ({ label: EXPENSE_META[category].label, value: expenses.byCategory[category], color: EXPENSE_META[category].color }))}
        />
      </section>
      <ExpensePanel plan={plan} selectedDayNumber={ws.selectedDayNumber} onSelectDay={ws.setSelectedDay} />
    </div>
  );
}
