"use client";

export type DonutSegment = { label: string; value: number; color: string };

/**
 * A dependency-free SVG donut with a centered total and a legend. Segments with
 * a zero value are skipped. `formatValue` renders both the center and legend.
 */
export function CategoryDonut({
  segments,
  centerLabel,
  formatValue
}: {
  segments: DonutSegment[];
  centerLabel: string;
  formatValue: (value: number) => string;
}): React.ReactElement {
  const active = segments.filter((segment) => segment.value > 0);
  const total = active.reduce((sum, segment) => sum + segment.value, 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="donut-chart">
      <svg viewBox="0 0 140 140" role="img" aria-label={`${centerLabel}: ${formatValue(total)}`}>
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={radius} className="donut-track" fill="none" strokeWidth="16" />
          {total > 0 &&
            active.map((segment) => {
              const fraction = segment.value / total;
              const dash = fraction * circumference;
              const circle = (
                <circle
                  key={segment.label}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth="16"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                >
                  <title>{`${segment.label}: ${formatValue(segment.value)}`}</title>
                </circle>
              );
              offset += dash;
              return circle;
            })}
        </g>
        <text x="70" y="66" textAnchor="middle" className="donut-total">{formatValue(total)}</text>
        <text x="70" y="84" textAnchor="middle" className="donut-caption">{centerLabel}</text>
      </svg>
      <ul className="donut-legend">
        {active.map((segment) => (
          <li key={segment.label}>
            <span className="donut-swatch" style={{ background: segment.color }} />
            <span className="donut-legend-label">{segment.label}</span>
            <strong>{formatValue(segment.value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
