"use client";

export type SparkPoint = { label: string; value: number };

/**
 * A compact area+line chart over an ordered series (e.g. spend or load per day).
 * Clicking a point calls `onSelect` with its index. Purely presentational SVG.
 */
export function Sparkline({
  points,
  color = "#2563eb",
  selectedIndex = -1,
  onSelect,
  formatValue
}: {
  points: SparkPoint[];
  color?: string;
  selectedIndex?: number;
  onSelect?: (index: number) => void;
  formatValue?: (value: number) => string;
}): React.ReactElement {
  const width = 320;
  const height = 96;
  const padX = 8;
  const padY = 12;
  const max = Math.max(1, ...points.map((point) => point.value));
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const step = points.length > 1 ? innerW / (points.length - 1) : 0;
  const x = (index: number): number => padX + (points.length > 1 ? index * step : innerW / 2);
  const y = (value: number): number => padY + innerH - (value / max) * innerH;

  const line = points.map((point, index) => `${index === 0 ? "M" : "L"} ${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`).join(" ");
  const area = points.length
    ? `${line} L ${x(points.length - 1).toFixed(1)} ${(padY + innerH).toFixed(1)} L ${x(0).toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
    : "";

  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Per-day series" preserveAspectRatio="xMidYMid meet">
      <path d={area} fill={color} opacity={0.12} />
      <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((point, index) => (
        <g key={point.label} onClick={() => onSelect?.(index)} className={onSelect ? "spark-point clickable" : "spark-point"}>
          <circle cx={x(index)} cy={y(point.value)} r={index === selectedIndex ? 5 : 3} fill={color} stroke="#fff" strokeWidth={index === selectedIndex ? 2 : 1} />
          <rect x={x(index) - step / 2} y={0} width={step || innerW} height={height} fill="transparent">
            <title>{`${point.label}: ${formatValue ? formatValue(point.value) : point.value}`}</title>
          </rect>
        </g>
      ))}
    </svg>
  );
}
