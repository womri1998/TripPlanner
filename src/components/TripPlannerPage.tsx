"use client";

import { useState } from "react";
import { TripPlan, TripRequest } from "../domain/schemas";

const initialRequest: TripRequest = { destination: "Paris", numberOfDays: 3, pace: "balanced", transportation: "mixed", interests: ["food", "culture"] };

export function TripPlannerPage(): React.ReactElement {
  const [request, setRequest] = useState<TripRequest>(initialRequest);
  const [plan, setPlan] = useState<TripPlan | null>(null);

  const generatePlan = async (): Promise<void> => {
    const response = await fetch("/api/trips/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
    setPlan(await response.json());
  };

  const recheck = async (): Promise<void> => {
    if (!plan) return;
    const response = await fetch("/api/trips/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(plan) });
    setPlan(await response.json());
  };

  const lighter = async (dayNumber: number): Promise<void> => {
    if (!plan) return;
    const response = await fetch("/api/trips/day-alternatives", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, dayNumber }) });
    setPlan(await response.json());
  };

  return <main className="layout">
    <section className="panel">
      <h2>Trip Request</h2>
      <label>Destination<input value={request.destination} onChange={(e) => setRequest({ ...request, destination: e.target.value })} /></label>
      <label>Days<input type="number" value={request.numberOfDays ?? 3} onChange={(e) => setRequest({ ...request, numberOfDays: Number(e.target.value) })} /></label>
      <label>Pace<select value={request.pace} onChange={(e) => setRequest({ ...request, pace: e.target.value as TripRequest["pace"] })}><option value="relaxed">Relaxed</option><option value="balanced">Balanced</option><option value="intense">Intense</option></select></label>
      <button onClick={generatePlan}>Generate trip plan</button>
      <button onClick={recheck} style={{ marginLeft: 8 }}>Run feasibility check again</button>
    </section>
    <section className="panel">
      <h2>Itinerary Workspace</h2>
      {plan ? plan.days.map((day) => <article key={day.dayNumber} className="day-card">
        <h3>{day.title}</h3><p>{day.summary}</p>
        <p><strong>Activity:</strong> {day.totalActivityMinutes} min | <strong>Transit:</strong> {day.totalTransitMinutes} min | <strong>Committed:</strong> {day.totalActivityMinutes + day.totalTransitMinutes} min</p>
        {day.warnings.map((w) => <span key={w.code + w.message} className={`badge ${w.severity}`}>{w.severity}: {w.code}</span>)}
        {day.stops.map((stop) => <div className="stop-card" key={stop.id}><strong>{stop.name}</strong><p>{stop.description}</p><small>{stop.category} · {stop.estimatedDurationMinutes} min</small></div>)}
        <button onClick={() => lighter(day.dayNumber)}>Make this day lighter</button>
      </article>) : <p>Generate a plan to start editing your itinerary.</p>}
      {plan && <>
      <h3>Assumptions</h3><ul>{plan.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
      <h3>Alternatives</h3><ul>{plan.alternatives.map((a) => <li key={a.title}>{a.title}: {a.description}</li>)}</ul>
      </>}
    </section>
    <aside className="panel">
      <h2>Map Placeholder</h2>
      <p>TODO: Replace with Mapbox/Google Maps SDK rendering.</p>
      <ul>{plan?.days.flatMap((day) => day.stops.map((stop) => <li key={`${day.dayNumber}-${stop.id}`}>Day {day.dayNumber}: {stop.name} ({stop.coordinates?.lat.toFixed(3)}, {stop.coordinates?.lng.toFixed(3)})</li>))}</ul>
    </aside>
  </main>;
}
