"use client";

import { useMemo, useState } from "react";
import { TripPlan } from "@tripplanner/core/schemas";
import { METRIC_LABELS, MetricDimension, scoreDay } from "@tripplanner/core/metrics";
import { computeExpenses } from "@tripplanner/core/expenses";
import { activityStyle, collectActivityTypes, inferActivityType } from "@tripplanner/core/activityTypes";
import { formatAmount } from "@tripplanner/core/money";
import { Sparkline } from "./Sparkline";

type MetricOption = {
  key: string;
  label: string;
  group: string;
  color: string;
  values: number[];
  format: (value: number) => string;
};

const DIMENSIONS: { dim: MetricDimension | "load"; label: string; color: string }[] = [
  { dim: "physical", label: METRIC_LABELS.physical, color: "#16a34a" },
  { dim: "mental", label: METRIC_LABELS.mental, color: "#7c3aed" },
  { dim: "driving", label: METRIC_LABELS.driving, color: "#2563eb" },
  { dim: "cost", label: METRIC_LABELS.cost, color: "#db2777" },
  { dim: "density", label: METRIC_LABELS.density, color: "#d97706" },
  { dim: "load", label: "Overall load", color: "#b42318" }
];

const minutesFmt = (value: number): string => (value >= 60 ? `${(value / 60).toFixed(1)} h` : `${Math.round(value)} min`);

/**
 * One chart, any metric. Instead of a separate graph per dimension, the traveler
 * picks what to plot per day — difficulty dimensions (physical, driving, …),
 * daily spend, or time spent on a kind of activity (art/culture, food, nature…).
 */
export function MetricExplorer({
  plan,
  selectedDayNumber,
  onSelectDay
}: {
  plan: TripPlan;
  selectedDayNumber: number;
  onSelectDay: (dayNumber: number) => void;
}): React.ReactElement {
  const options = useMemo<MetricOption[]>(() => {
    const list: MetricOption[] = DIMENSIONS.map(({ dim, label, color }) => ({
      key: `dim:${dim}`,
      label,
      group: "Difficulty & density",
      color,
      values: plan.days.map((day) => scoreDay(day, plan.currency)[dim].score),
      format: (value) => `${Math.round(value)}/100`
    }));

    const expenses = computeExpenses(plan);
    if (expenses.hasData) {
      const code = expenses.currency;
      list.push({
        key: "spend",
        label: "Daily spend",
        group: "Money",
        color: "#2563eb",
        values: expenses.days.map((day) => day.total),
        format: (value) => (code ? formatAmount(value, code) : String(Math.round(value)))
      });
    }

    const present = collectActivityTypes(
      plan.days.flatMap((day) => day.stops.map((stop) => stop.activityType ?? inferActivityType(stop.category, stop.name)))
    );
    for (const type of present) {
      list.push({
        key: `act:${type}`,
        label: activityStyle(type).label,
        group: "Time by activity",
        color: activityStyle(type).color,
        values: plan.days.map((day) =>
          day.stops.reduce((sum, stop) => ((stop.activityType ?? inferActivityType(stop.category, stop.name)) === type ? sum + stop.estimatedDurationMinutes : sum), 0)
        ),
        format: minutesFmt
      });
    }
    return list;
  }, [plan]);

  const [selectedKey, setSelectedKey] = useState<string>(() => (options.some((option) => option.key === "spend") ? "spend" : "dim:load"));
  const active = options.find((option) => option.key === selectedKey) ?? options[0];
  const groups = [...new Set(options.map((option) => option.group))];
  const selectedIndex = plan.days.findIndex((day) => day.dayNumber === selectedDayNumber);

  return (
    <div className="metric-explorer">
      <div className="section-heading">
        <div><span className="eyebrow">Across the trip</span><h3>Explore a metric per day</h3></div>
        <select className="metric-picker" value={selectedKey} onChange={(event) => setSelectedKey(event.target.value)} aria-label="Choose a metric to plot">
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {options.filter((option) => option.group === group).map((option) => (
                <option key={option.key} value={option.key}>{option.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <Sparkline
        color={active.color}
        selectedIndex={selectedIndex}
        onSelect={(index) => onSelectDay(plan.days[index].dayNumber)}
        formatValue={active.format}
        points={plan.days.map((day, index) => ({ label: `Day ${day.dayNumber}`, value: active.values[index] ?? 0 }))}
      />
      <p className="metric-hint">Showing <strong>{active.label}</strong> per day. Tap a point to focus that day.</p>
    </div>
  );
}
