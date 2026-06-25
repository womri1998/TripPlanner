"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { MetricBars } from "@/src/components/charts/MetricBars";
import { CategoryDonut } from "@/src/components/charts/CategoryDonut";
import { MetricExplorer } from "@/src/components/charts/MetricExplorer";
import { scoreTrip, METRIC_LABELS, MetricDimension } from "@tripplanner/core/metrics";
import { computeExpenses, EXPENSE_CATEGORIES, EXPENSE_META } from "@tripplanner/core/expenses";
import { ACTIVITY_STYLES, activityStyle, collectActivityTypes, inferActivityType } from "@tripplanner/core/activityTypes";
import { formatAmount } from "@tripplanner/core/money";
import { ActivityType, TripTodo } from "@tripplanner/core/schemas";

const DIMENSIONS: MetricDimension[] = ["physical", "mental", "driving", "cost", "density"];
const COMMODITY_CATEGORIES: TripTodo["category"][] = ["lodging", "transport", "reservation"];

export default function OverviewPage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  const plan = ws.plan;

  const metrics = useMemo(() => (plan ? scoreTrip(plan) : null), [plan]);
  const expenses = useMemo(() => (plan ? computeExpenses(plan) : null), [plan]);
  const activityMix = useMemo(() => {
    if (!plan) return [];
    const counts = new Map<ActivityType, number>();
    for (const day of plan.days) {
      for (const stop of day.stops) {
        const type = stop.activityType ?? inferActivityType(stop.category, stop.name);
        counts.set(type, (counts.get(type) ?? 0) + 1);
      }
    }
    return collectActivityTypes(counts.keys()).map((type) => ({ type, count: counts.get(type) ?? 0 }));
  }, [plan]);

  if (!plan || !metrics || !expenses) return null;

  const stopCount = plan.days.reduce((sum, day) => sum + day.stops.length, 0);
  const code = expenses.currency;
  const money = (value: number): string => (code ? formatAmount(value, code) : String(Math.round(value)));
  const tripId = ws.tripId;
  const doneTodos = plan.todos.filter((todo) => todo.status === "booked" || todo.status === "not_required").length;
  const commodityCount = plan.todos.filter((todo) => COMMODITY_CATEGORIES.includes(todo.category)).length;

  const sections: { href: string; title: string; stat: string; glyph: string }[] = [
    { href: `/trips/${tripId}/activities`, title: "Activities", glyph: "🧭", stat: `${plan.days.length} days · ${stopCount} stops` },
    { href: `/trips/${tripId}/commodities`, title: "Commodities", glyph: "🛏️", stat: commodityCount ? `${commodityCount} to arrange` : "Lodging & transport" },
    { href: `/trips/${tripId}/economy`, title: "Economy", glyph: "💷", stat: expenses.hasData ? `${money(expenses.total)} pp` : "No prices yet" },
    { href: `/trips/${tripId}/tasks`, title: "Tasks", glyph: "✅", stat: plan.todos.length ? `${doneTodos}/${plan.todos.length} done` : "No tasks yet" },
    { href: `/trips/${tripId}/routing`, title: "Routing", glyph: "🗺️", stat: `${metrics.totals.walkKm} km walked` },
    ...(ws.canManage ? [{ href: `/trips/${tripId}/management`, title: "Management", glyph: "⚙️", stat: `${plan.members.length || 1} traveler${plan.members.length === 1 ? "" : "s"}` }] : [])
  ];

  return (
    <div className="overview-grid">
      <section className="card overview-hero">
        <span className="eyebrow">Trip summary</span>
        <h2>{plan.title}</h2>
        <p>{plan.summary}</p>
        {plan.globalWarnings.map((warning) => (
          <div className={`inline-warning ${warning.severity}`} key={`${warning.code}-${warning.message}`}>{warning.message}</div>
        ))}
        <div className="overview-stats">
          <div><strong>{plan.days.length}</strong><span>days</span></div>
          <div><strong>{stopCount}</strong><span>stops</span></div>
          <div><strong>{plan.members.length || 1}</strong><span>travelers</span></div>
          {metrics.peakDayNumber && <div><strong>Day {metrics.peakDayNumber}</strong><span>busiest</span></div>}
          {expenses.hasData && <div><strong>{money(expenses.total)}</strong><span>per person</span></div>}
        </div>
      </section>

      <section className="card overview-chart">
        <div className="section-heading"><div><span className="eyebrow">Difficulty &amp; density</span><h3>How demanding is the trip</h3></div><span className={`load-badge ${metrics.load.level}`}>{metrics.load.level}</span></div>
        <MetricBars rows={DIMENSIONS.map((dimension) => ({ label: METRIC_LABELS[dimension], score: metrics[dimension].score, level: metrics[dimension].level }))} />
        {metrics.peakDayNumber && <p className="metric-hint">Most demanding day: Day {metrics.peakDayNumber}. Open Routing to compare days.</p>}
      </section>

      <section className="card overview-chart">
        <div className="section-heading"><div><span className="eyebrow">Where the money goes</span><h3>Spend by topic</h3></div></div>
        {expenses.hasData ? (
          <>
            <CategoryDonut
              centerLabel="per person"
              formatValue={money}
              segments={EXPENSE_CATEGORIES.map((category) => ({ label: EXPENSE_META[category].label, value: expenses.byCategory[category], color: EXPENSE_META[category].color }))}
            />
            {expenses.hasEstimates && <p className="metric-hint">Includes ~{money(expenses.estimatedTotal)} estimated.</p>}
          </>
        ) : (
          <p className="metric-hint">No prices on this itinerary yet.</p>
        )}
      </section>

      <section className="card overview-chart wide">
        <MetricExplorer plan={plan} selectedDayNumber={ws.selectedDayNumber} onSelectDay={ws.setSelectedDay} />
      </section>

      <section className="card overview-chart wide">
        <div className="section-heading"><div><span className="eyebrow">Activity mix</span><h3>What you’ll be doing</h3></div></div>
        <div className="activity-mix-bar">
          {activityMix.map(({ type, count }) => (
            <span key={type} className="activity-mix-seg" style={{ flexGrow: count, background: ACTIVITY_STYLES[type].color }} title={`${ACTIVITY_STYLES[type].label}: ${count}`} />
          ))}
        </div>
        <ul className="activity-mix-legend">
          {activityMix.map(({ type, count }) => (
            <li key={type}><span className="donut-swatch" style={{ background: activityStyle(type).color }} />{activityStyle(type).glyph} {activityStyle(type).label}<strong>{count}</strong></li>
          ))}
        </ul>
      </section>

      <section className="overview-sections">
        {sections.map((section) => (
          <Link key={section.href} href={section.href} className="card section-card">
            <span className="section-glyph" aria-hidden>{section.glyph}</span>
            <span className="section-card-title">{section.title}</span>
            <span className="section-card-stat">{section.stat}</span>
          </Link>
        ))}
      </section>
    </div>
  );
}
