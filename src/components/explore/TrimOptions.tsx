"use client";

import { useMemo } from "react";
import { Visit } from "@tripplanner/core/progress";
import { buildTrimOptions } from "@tripplanner/core/trim";
import { TripPlan } from "@tripplanner/core/schemas";

type Props = {
  plan: TripPlan;
  dayNumber: number;
  visits: Visit[];
  onApply: (plan: TripPlan) => void;
  onClose: () => void;
};

export function TrimOptions({ plan, dayNumber, visits, onApply, onClose }: Props): React.ReactElement {
  const options = useMemo(
    () => buildTrimOptions({ plan, dayNumber, visits, now: new Date() }),
    [plan, dayNumber, visits]
  );

  return (
    <div className="trim-options">
      <div className="trim-head">
        <span className="eyebrow">Get back on time</span>
        <button type="button" className="text-button" onClick={onClose}>Dismiss</button>
      </div>
      {options.length === 0 ? (
        <p className="explore-hint">No automatic trim found — edit the day in Activities to adjust it by hand.</p>
      ) : (
        options.map((option) => (
          <div className="trim-option" key={option.id}>
            <div className="trim-option-body">
              <strong>{option.label}</strong>
              <span>{option.detail}</span>
            </div>
            <button type="button" className="secondary-action" onClick={() => onApply(option.nextPlan)}>
              Apply
            </button>
          </div>
        ))
      )}
    </div>
  );
}
