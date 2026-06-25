"use client";

import { useEffect, useState } from "react";

/**
 * An indeterminate progress bar with a rotating stage label, for long
 * single-request operations (e.g. the multi-agent itinerary build) that can't
 * stream real progress. The label advances through `stages` and holds on the
 * last one, so it never claims completion before the work actually finishes.
 */
export function StagedProgress({
  stages,
  intervalMs = 2200,
  className
}: {
  stages: string[];
  intervalMs?: number;
  className?: string;
}): React.ReactElement {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
    if (stages.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((current) => Math.min(current + 1, stages.length - 1));
    }, intervalMs);
    return () => clearInterval(timer);
  }, [stages, intervalMs]);

  return (
    <div className={`staged-progress ${className ?? ""}`} role="status" aria-live="polite">
      <div className="staged-progress-bar" aria-hidden>
        <span className="staged-progress-fill" />
      </div>
      <p className="staged-progress-label">{stages[index] ?? stages.at(-1)}</p>
    </div>
  );
}
