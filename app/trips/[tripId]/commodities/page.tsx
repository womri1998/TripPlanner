"use client";

import { useMemo } from "react";
import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { TripTodoPanel } from "@/src/components/TripTodoPanel";
import { activityStyle, inferActivityType } from "@tripplanner/core/activityTypes";
import { formatWithHome } from "@tripplanner/core/money";
import { tripStartDate } from "@tripplanner/core/todos";
import { ActivityType, TripTodo } from "@tripplanner/core/schemas";

const COMMODITY_CATEGORIES: TripTodo["category"][] = ["lodging", "transport", "reservation"];
const COMMODITY_ACTIVITY: ActivityType[] = ["lodging", "transport"];

export default function CommoditiesPage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  const plan = ws.plan;
  const tripStart = useMemo(() => (plan ? tripStartDate(plan) : null), [plan]);

  const logisticsStops = useMemo(() => {
    if (!plan) return [];
    return plan.days.flatMap((day) =>
      day.stops
        .filter((stop) => COMMODITY_ACTIVITY.includes(stop.activityType ?? inferActivityType(stop.category, stop.name)))
        .map((stop) => ({ dayNumber: day.dayNumber, stop }))
    );
  }, [plan]);

  if (!plan) return null;

  const commodityTodos = plan.todos.filter((todo) => COMMODITY_CATEGORIES.includes(todo.category));

  return (
    <div className="commodities-layout">
      <section className="card">
        <div className="section-heading">
          <div><span className="eyebrow">Stays &amp; transfers</span><h3>Lodging &amp; transport</h3></div>
          <span className="members-count">{logisticsStops.length} on the itinerary</span>
        </div>
        {logisticsStops.length === 0 ? (
          <p className="metric-hint">No lodging or transport stops are part of the day-by-day plan. Bookings you still need to make appear below.</p>
        ) : (
          <ul className="commodity-list">
            {logisticsStops.map(({ dayNumber, stop }) => {
              const style = activityStyle(stop.activityType ?? inferActivityType(stop.category, stop.name));
              return (
                <li key={stop.id} className="commodity-row" style={{ ["--activity-color" as string]: style.color }}>
                  <span className="commodity-glyph" style={{ background: style.color }}>{style.glyph}</span>
                  <div className="commodity-main">
                    <strong>{stop.name}</strong>
                    <small>Day {dayNumber} · {stop.category}{stop.formattedAddress ? ` · ${stop.formattedAddress}` : ""}</small>
                  </div>
                  {stop.estimatedCost && <span className="money-chip">{formatWithHome(stop.estimatedCost, plan.currency)}</span>}
                  {stop.googleMapsUri && <a href={stop.googleMapsUri} target="_blank" rel="noreferrer">Map ↗</a>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {commodityTodos.length > 0 ? (
        <TripTodoPanel todos={commodityTodos} currency={plan.currency} tripStart={tripStart} editable={ws.canEdit} onChange={ws.updateTodos} />
      ) : (
        <section className="card"><p className="metric-hint">No lodging, transport, or reservation bookings are outstanding.</p></section>
      )}
    </div>
  );
}
