"use client";

import { useEffect, useMemo, useState } from "react";
import { Nudge } from "@tripplanner/core/nudges";
import { Visit } from "@tripplanner/core/progress";
import { adjustDaySchedule, formatClock } from "@tripplanner/core/schedule";
import { activityStyle, inferActivityType } from "@tripplanner/core/activityTypes";
import { TripPlan } from "@tripplanner/core/schemas";
import { TrimOptions } from "./TrimOptions";

type Props = {
  plan: TripPlan;
  visitedStopIds: string[];
  visits: Visit[];
  nudges: Nudge[];
  dayNumber: number;
  onMarkVisited: (stopId: string, visited: boolean) => void;
  onDepartNow: (stopId: string) => void;
  /** Provided only when the trip is editable — enables one-tap day trimming. */
  onApplyTrim?: (plan: TripPlan) => void;
};

export function ProgressPanel({ plan, visitedStopIds, visits, nudges, dayNumber, onMarkVisited, onDepartNow, onApplyTrim }: Props): React.ReactElement {
  const visited = useMemo(() => new Set(visitedStopIds), [visitedStopIds]);
  const day = plan.days.find((candidate) => candidate.dayNumber === dayNumber) ?? plan.days[0];

  // Advance the clock so the projected schedule keeps drifting while idle.
  const [tick, setTick] = useState(0);
  const [showTrim, setShowTrim] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setTick((value) => value + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const schedule = useMemo(
    () => (day ? adjustDaySchedule({ day, visits, now: new Date() }) : null),
    [day, visits, tick]
  );
  const entryByStop = useMemo(
    () => new Map((schedule?.entries ?? []).map((entry) => [entry.stopId, entry])),
    [schedule]
  );

  const totalStops = plan.days.reduce((sum, current) => sum + current.stops.length, 0);
  const overallVisited = plan.days.reduce(
    (sum, current) => sum + current.stops.filter((stop) => visited.has(stop.id)).length,
    0
  );
  const overallPct = totalStops > 0 ? Math.round((overallVisited / totalStops) * 100) : 0;
  const dayVisited = day ? day.stops.filter((stop) => visited.has(stop.id)).length : 0;

  const runningLate = schedule ? schedule.overrunMinutes > 15 || schedule.shiftMinutes > 15 : false;
  const ahead = schedule ? !runningLate && schedule.shiftMinutes < -15 : false;

  return (
    <section className="card explore-progress">
      {nudges.length > 0 && (
        <div className="nudge-stack">
          {nudges.map((nudge) => (
            <div className={`nudge-banner ${nudge.severity}`} key={nudge.id}>
              <div className="nudge-body">
                <strong>{nudge.title}</strong>
                <p>{nudge.message}</p>
              </div>
              {nudge.suggestion?.mapsUrl && (
                <a href={nudge.suggestion.mapsUrl} target="_blank" rel="noreferrer" className="nudge-action">
                  Go ↗
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {schedule && (runningLate || ahead) && (
        <div className={`nudge-banner ${runningLate ? "warning" : "info"}`}>
          <div className="nudge-body">
            <strong>
              {runningLate
                ? `Running ~${Math.round(schedule.shiftMinutes)} min behind`
                : `Ahead by ~${Math.abs(Math.round(schedule.shiftMinutes))} min`}
            </strong>
            <p>
              {schedule.projectedEndMin != null
                ? `At this pace you'll finish around ${formatClock(schedule.projectedEndMin)}`
                : "The rest of the day has been re-timed"}
              {schedule.plannedEndMin != null && ` (planned ${formatClock(schedule.plannedEndMin)})`}
              {runningLate ? " — consider trimming a stop or a stay." : " — you've got buffer time."}
            </p>
          </div>
          {runningLate && onApplyTrim && (
            <button type="button" className="nudge-action-button" onClick={() => setShowTrim((open) => !open)}>
              {showTrim ? "Hide" : "Trim the day"}
            </button>
          )}
        </div>
      )}

      {showTrim && onApplyTrim && day && (
        <TrimOptions
          plan={plan}
          dayNumber={day.dayNumber}
          visits={visits}
          onApply={(next) => {
            onApplyTrim(next);
            setShowTrim(false);
          }}
          onClose={() => setShowTrim(false)}
        />
      )}

      <div className="section-heading">
        <div>
          <span className="eyebrow">Trip progress</span>
          <h3>{overallVisited} of {totalStops} stops visited</h3>
        </div>
        <span className="load-badge moderate">{overallPct}%</span>
      </div>
      <div className="metric-track">
        <span className="metric-fill moderate" style={{ width: `${overallPct}%` }} />
      </div>

      {day && (
        <div className="explore-checklist">
          <span className="eyebrow">Day {day.dayNumber} · {dayVisited}/{day.stops.length} done</span>
          {day.stops.map((stop) => {
            const isVisited = visited.has(stop.id);
            const style = activityStyle(stop.activityType ?? inferActivityType(stop.category, stop.name));
            const entry = entryByStop.get(stop.id);
            const showDelta = entry && entry.status !== "done" && Math.abs(entry.deltaMinutes) >= 5;
            return (
              <label className={`checklist-row ${isVisited ? "done" : ""}`} key={stop.id}>
                <input
                  type="checkbox"
                  checked={isVisited}
                  onChange={(event) => onMarkVisited(stop.id, event.target.checked)}
                />
                <span className="checklist-glyph" aria-hidden>{style.glyph}</span>
                <span className="checklist-name">{stop.name}</span>
                {entry?.adjustedStartMin != null && (
                  <span className="checklist-time">{formatClock(entry.adjustedStartMin)}</span>
                )}
                {showDelta && (
                  <span className={`delta-pill ${entry!.deltaMinutes > 0 ? "late" : "early"}`}>
                    {entry!.deltaMinutes > 0 ? `+${entry!.deltaMinutes}` : entry!.deltaMinutes}m
                  </span>
                )}
                {entry?.status === "current" && (
                  <button
                    type="button"
                    className="leaving-now"
                    onClick={(event) => {
                      event.preventDefault();
                      onDepartNow(stop.id);
                    }}
                  >
                    Leaving now
                  </button>
                )}
              </label>
            );
          })}
        </div>
      )}
    </section>
  );
}
