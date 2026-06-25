"use client";

import { useMemo } from "react";
import { TripPlan } from "@tripplanner/core/schemas";
import { EXPENSE_CATEGORIES, EXPENSE_META, computeExpenses } from "@tripplanner/core/expenses";
import { formatAmount } from "@tripplanner/core/money";

export function ExpensePanel({
  plan,
  selectedDayNumber,
  onSelectDay
}: {
  plan: TripPlan;
  selectedDayNumber: number;
  onSelectDay: (dayNumber: number) => void;
}): React.ReactElement | null {
  const expenses = useMemo(() => computeExpenses(plan), [plan]);
  if (!expenses.hasData) return null;

  const code = expenses.currency ?? "";
  const fmt = (value: number): string => (code ? formatAmount(value, code) : String(Math.round(value)));

  // --- chart geometry ---
  const days = expenses.days;
  const colW = days.length > 16 ? 18 : 26;
  const barW = Math.round(colW * 0.62);
  const plotTop = 12;
  const plotBottom = 150;
  const plotHeight = plotBottom - plotTop;
  const width = Math.max(days.length * colW, 220);
  const height = 176;
  const scale = expenses.maxDayTotal > 0 ? plotHeight / expenses.maxDayTotal : 0;
  const labelEvery = days.length > 14 ? 3 : days.length > 8 ? 2 : 1;

  return (
    <section className="card expense-card">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Where the money goes</span>
          <h3>Expenses by topic & day</h3>
        </div>
        <span className="expense-total">{fmt(expenses.total)} <small>pp</small></span>
      </div>

      <div className="expense-legend">
        {EXPENSE_CATEGORIES.filter((category) => expenses.byCategory[category] > 0).map((category) => (
          <span className="expense-chip" key={category}>
            <span className="expense-swatch" style={{ background: EXPENSE_META[category].color }} />
            {EXPENSE_META[category].label}
            <strong>{fmt(expenses.byCategory[category])}</strong>
            {expenses.estimatedByCategory[category] > 0 && <em className="est-tag" title="Includes estimated amounts">est.</em>}
          </span>
        ))}
      </div>
      {expenses.hasEstimates && (
        <p className="metric-hint">Includes ~{fmt(expenses.estimatedTotal)} estimated — replace with real prices as you book or pay.</p>
      )}

      <div className="expense-chart">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily spending by category" preserveAspectRatio="xMidYMid meet">
          {days.map((day, index) => {
            const x = index * colW + (colW - barW) / 2;
            const isSelected = day.dayNumber === selectedDayNumber;
            let cursor = plotBottom;
            const segments = EXPENSE_CATEGORIES.flatMap((category) => {
              const amount = day.byCategory[category];
              if (amount <= 0) return [];
              const segHeight = amount * scale;
              cursor -= segHeight;
              return [{ category, y: cursor, h: segHeight }];
            });
            return (
              <g key={day.dayNumber} className={`expense-col ${isSelected ? "selected" : ""}`} onClick={() => onSelectDay(day.dayNumber)}>
                {isSelected && <rect x={index * colW} y={plotTop - 4} width={colW} height={plotHeight + 4} className="expense-col-bg" />}
                <rect x={index * colW} y={plotTop - 4} width={colW} height={height - plotTop} fill="transparent">
                  <title>{`Day ${day.dayNumber}: ${fmt(day.total)}`}</title>
                </rect>
                {day.total === 0 && <line x1={x} y1={plotBottom} x2={x + barW} y2={plotBottom} className="expense-zero" />}
                {segments.map((segment) => (
                  <rect
                    key={segment.category}
                    x={x}
                    y={segment.y}
                    width={barW}
                    height={Math.max(segment.h, 0.5)}
                    rx={1.5}
                    fill={EXPENSE_META[segment.category].color}
                  />
                ))}
                {(index % labelEvery === 0) && (
                  <text x={x + barW / 2} y={plotBottom + 14} textAnchor="middle" className="expense-axis">{day.dayNumber}</text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      {expenses.peakDayNumber && (
        <p className="metric-hint">Priciest day: Day {expenses.peakDayNumber} ({fmt(expenses.days.find((day) => day.dayNumber === expenses.peakDayNumber)?.total ?? 0)}). Tap a bar to jump to that day.</p>
      )}
    </section>
  );
}
