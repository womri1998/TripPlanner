"use client";

import { useMemo } from "react";
import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { TripMap } from "@/src/components/TripMap";
import { RouteMetricsPanel } from "@/src/components/RouteMetricsPanel";

export default function RoutingPage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  const plan = ws.plan;

  const selectedDay = useMemo(
    () => plan?.days.find((day) => day.dayNumber === ws.selectedDayNumber) ?? plan?.days[0],
    [plan, ws.selectedDayNumber]
  );

  if (!plan) return null;

  return (
    <div className="routing-layout">
      <div className="routing-map">
        <TripMap
          plan={plan}
          viewMode={ws.mapView}
          selectedDayNumber={selectedDay?.dayNumber ?? ws.selectedDayNumber}
          selectedSegmentId={ws.selectedSegmentId}
          selectedStopId={ws.selectedStopId}
          comparePlan={ws.comparePlan}
          compareLabel={ws.compareLabel}
          onViewModeChange={ws.setMapView}
          onSelectDay={ws.setSelectedDay}
          onSelectStop={ws.selectStop}
          onSelectSegment={ws.selectSegment}
        />
      </div>

      <aside className="routing-side">
        <section className="card comparison-bar">
          <div className="section-heading">
            <div><span className="eyebrow">Compare routes</span><h3>Weigh the options</h3></div>
            {ws.comparePlan && <button type="button" className="text-button" onClick={ws.clearComparison}>Clear overlay</button>}
          </div>
          {ws.comparePlan ? (
            <div className="comparison-active">
              <p>Overlaying <strong>{ws.compareLabel}</strong> (shown in <span className="compare-swatch" />). Deltas appear in the metrics below.</p>
              {ws.compareKind !== "day" && <button type="button" className="primary-action" onClick={ws.applyComparison}>Use this version</button>}
            </div>
          ) : (
            <div className="comparison-controls">
              <p>Overlay an alternative to compare difficulty, cost, and density before deciding.</p>
              {selectedDay && (
                <button type="button" className="secondary-action" onClick={() => void ws.proposeLighter(selectedDay.dayNumber)} disabled={ws.compareBusy}>
                  {ws.compareBusy ? "Drafting…" : `Suggest a lighter Day ${selectedDay.dayNumber}`}
                </button>
              )}
              {plan.days.length > 1 && selectedDay && (
                <label className="compare-day-picker">
                  Compare Day {selectedDay.dayNumber} with
                  <select
                    defaultValue=""
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      if (value) ws.compareWithDay(value);
                      event.target.value = "";
                    }}
                  >
                    <option value="" disabled>Pick a day…</option>
                    {plan.days.filter((day) => day.dayNumber !== selectedDay.dayNumber).map((day) => (
                      <option key={day.dayNumber} value={day.dayNumber}>Day {day.dayNumber} — {day.title}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </section>

        <RouteMetricsPanel
          plan={plan}
          selectedDayNumber={selectedDay?.dayNumber ?? ws.selectedDayNumber}
          selectedSegmentId={ws.selectedSegmentId}
          comparePlan={ws.comparePlan}
          compareLabel={ws.compareLabel}
        />
      </aside>
    </div>
  );
}
