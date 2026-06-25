"use client";

import { useMemo } from "react";
import { TripPlan } from "@tripplanner/core/schemas";
import {
  DayMetrics,
  METRIC_LABELS,
  MetricDelta,
  MetricDimension,
  ScoredMetric,
  compareMetrics,
  scoreDay,
  scoreSegment,
  scoreTrip
} from "@tripplanner/core/metrics";
import { transportStyle } from "@tripplanner/core/transport";
import { formatAmount } from "@tripplanner/core/money";

const DIMENSIONS: MetricDimension[] = ["physical", "mental", "driving", "cost", "density"];

function MetricBar({ label, metric, hint }: { label: string; metric: ScoredMetric; hint?: string }): React.ReactElement {
  return (
    <div className="metric-row">
      <div className="metric-head">
        <span className="metric-label">{label}</span>
        <span className={`metric-value ${metric.level}`}>{metric.score}</span>
      </div>
      <div className="metric-track">
        <span className={`metric-fill ${metric.level}`} style={{ width: `${metric.score}%` }} />
      </div>
      {hint && <span className="metric-hint">{hint}</span>}
    </div>
  );
}

function DeltaChips({ deltas, label }: { deltas: MetricDelta[]; label: string }): React.ReactElement {
  return (
    <div className="metric-deltas">
      <span className="eyebrow">{label}</span>
      <div className="delta-chip-row">
        {deltas.map((delta) => (
          <span className={`delta-chip ${delta.direction}`} key={delta.dimension}>
            <strong>{METRIC_LABELS[delta.dimension]}</strong>
            {delta.before}→{delta.after}
            <em>{delta.direction === "easier" ? "↓" : delta.direction === "harder" ? "↑" : "="}</em>
          </span>
        ))}
      </div>
    </div>
  );
}

const dimensionHints = (metrics: DayMetrics, homeCurrency?: string | null): Partial<Record<MetricDimension, string>> => ({
  physical: `${metrics.totals.walkKm} km on foot · ${Math.round(metrics.totals.activityMinutes / 60)}h active`,
  mental: `${metrics.totals.stops} stops · ${metrics.totals.modeSwitches} mode switches`,
  driving: metrics.totals.driveKm > 0 ? `${metrics.totals.driveKm} km behind the wheel` : "No driving",
  cost:
    metrics.totals.moneyHome !== null && homeCurrency
      ? `${formatAmount(metrics.totals.moneyHome, homeCurrency)} in known prices`
      : `~${metrics.totals.costEstimate} per person`,
  density: `${Math.round((metrics.totals.committedMinutes / metrics.totals.windowMinutes) * 100)}% of day committed`
});

export function RouteMetricsPanel({
  plan,
  selectedDayNumber,
  selectedSegmentId,
  comparePlan = null,
  compareLabel = "Comparison"
}: {
  plan: TripPlan;
  selectedDayNumber: number;
  selectedSegmentId: string | null;
  comparePlan?: TripPlan | null;
  compareLabel?: string;
}): React.ReactElement {
  const day = plan.days.find((candidate) => candidate.dayNumber === selectedDayNumber) ?? plan.days[0];
  const dayMetrics = useMemo(() => (day ? scoreDay(day, plan.currency) : null), [day, plan.currency]);
  const tripMetrics = useMemo(() => scoreTrip(plan), [plan]);

  const selectedSegment = useMemo(() => {
    if (!selectedSegmentId) return null;
    for (const candidate of plan.days) {
      const segment = candidate.routeSegments.find((item) => item.id === selectedSegmentId);
      if (segment) return segment;
    }
    return null;
  }, [plan, selectedSegmentId]);

  const segmentMetrics = useMemo(() => (selectedSegment ? scoreSegment(selectedSegment) : null), [selectedSegment]);

  const dayDelta = useMemo(() => {
    if (!comparePlan || !dayMetrics) return null;
    const counterpart = comparePlan.days.find((candidate) => candidate.dayNumber === selectedDayNumber) ?? comparePlan.days[0];
    if (!counterpart) return null;
    return compareMetrics(dayMetrics, scoreDay(counterpart, comparePlan.currency));
  }, [comparePlan, dayMetrics, selectedDayNumber]);

  const tripDelta = useMemo(() => {
    if (!comparePlan) return null;
    return compareMetrics(tripMetrics, scoreTrip(comparePlan));
  }, [comparePlan, tripMetrics]);

  if (!day || !dayMetrics) return <></>;

  const hints = dimensionHints(dayMetrics, plan.currency?.home);

  return (
    <section className="card metrics-card">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Difficulty &amp; density</span>
          <h3>Day {day.dayNumber} load</h3>
        </div>
        <span className={`load-badge ${dayMetrics.load.level}`}>{dayMetrics.load.level}</span>
      </div>

      <div className="metric-list">
        {DIMENSIONS.map((dimension) => (
          <MetricBar key={dimension} label={METRIC_LABELS[dimension]} metric={dayMetrics[dimension]} hint={hints[dimension]} />
        ))}
      </div>

      {dayMetrics.reasons.length > 0 && (
        <p className="metric-reasons">{dayMetrics.reasons.join(" · ")}</p>
      )}

      {dayDelta && <DeltaChips deltas={dayDelta} label={`${compareLabel} vs current — this day`} />}

      {segmentMetrics && selectedSegment && (
        <div className="segment-metrics">
          <span className="eyebrow">Selected leg</span>
          <h4>
            {transportStyle(selectedSegment.mode).glyph} {transportStyle(selectedSegment.mode).label} ·{" "}
            {segmentMetrics.distanceKm} km · {segmentMetrics.durationMinutes} min
          </h4>
          <div className="metric-list compact">
            <MetricBar label="Physical" metric={segmentMetrics.physical} />
            <MetricBar label="Mental" metric={segmentMetrics.mental} />
            <MetricBar label="Driving" metric={segmentMetrics.driving} />
            <MetricBar label="Cost" metric={segmentMetrics.cost} hint={`~${segmentMetrics.costEstimate} per person`} />
          </div>
        </div>
      )}

      <div className="trip-rollup">
        <span className="eyebrow">Whole trip</span>
        <div className="rollup-grid">
          <span><strong>{tripMetrics.totals.walkKm}</strong> km walked</span>
          <span><strong>{tripMetrics.totals.driveKm}</strong> km driven</span>
          <span><strong>{Math.round(tripMetrics.totals.transitMinutes / 60)}</strong> h transit</span>
          {tripMetrics.totals.moneyHome !== null && tripMetrics.totals.homeCurrency ? (
            <span><strong>{formatAmount(tripMetrics.totals.moneyHome, tripMetrics.totals.homeCurrency)}</strong> known costs</span>
          ) : (
            <span><strong>~{tripMetrics.totals.costEstimate}</strong> per person</span>
          )}
        </div>
        {tripMetrics.peakDayNumber && (
          <p className="metric-hint">Most demanding: Day {tripMetrics.peakDayNumber}</p>
        )}
        {tripDelta && <DeltaChips deltas={tripDelta} label={`${compareLabel} vs current — whole trip`} />}
      </div>
    </section>
  );
}
