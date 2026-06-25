"use client";

export type MetricRow = { label: string; score: number; level: string; hint?: string };

/** Horizontal 0–100 intensity bars, reusing the difficulty-metric styling. */
export function MetricBars({ rows }: { rows: MetricRow[] }): React.ReactElement {
  return (
    <div className="metric-list">
      {rows.map((row) => (
        <div className="metric-row" key={row.label}>
          <div className="metric-head">
            <span className="metric-label">{row.label}</span>
            <span className={`metric-value ${row.level}`}>{row.score}</span>
          </div>
          <div className="metric-track">
            <span className={`metric-fill ${row.level}`} style={{ width: `${row.score}%` }} />
          </div>
          {row.hint && <span className="metric-hint">{row.hint}</span>}
        </div>
      ))}
    </div>
  );
}
