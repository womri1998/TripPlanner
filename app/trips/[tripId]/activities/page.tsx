"use client";

import { useEffect, useMemo, useState } from "react";
import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { MealSlotCard, PlaceCard, singleModeDayUrl } from "@/src/components/activities/cards";
import { TripMap } from "@/src/components/TripMap";
import { transportStyle } from "@tripplanner/core/transport";
import { formatWithHome } from "@tripplanner/core/money";

type Layout = "list" | "split" | "map";
const LAYOUTS: { id: Layout; label: string }[] = [
  { id: "list", label: "List" },
  { id: "split", label: "Split" },
  { id: "map", label: "Map" }
];
const LAYOUT_KEY = "tripplanner.activitiesLayout";

export default function ActivitiesPage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  const plan = ws.plan;
  const [instruction, setInstruction] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayoutState] = useState<Layout>("split");

  // Restore the saved layout preference, and default the map to the day's route
  // (this section is day-centric) the first time it's shown.
  useEffect(() => {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved === "list" || saved === "split" || saved === "map") setLayoutState(saved);
  }, []);
  useEffect(() => {
    if (ws.mapView === "trip") ws.setMapView("day");
    // run once on mount so it never fights a manual map-layer change afterwards
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setLayout = (next: Layout): void => {
    setLayoutState(next);
    try {
      localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      /* storage disabled — the choice still applies for this session */
    }
  };

  const selectedDay = useMemo(
    () => plan?.days.find((day) => day.dayNumber === ws.selectedDayNumber) ?? plan?.days[0],
    [plan, ws.selectedDayNumber]
  );

  if (!plan || !selectedDay) return null;

  const sendRefine = async (): Promise<void> => {
    const text = instruction.trim();
    if (!text) return;
    setError(null);
    setReply(null);
    try {
      const message = await ws.refine(text);
      setReply(message);
      setInstruction("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  const dayUrl = singleModeDayUrl(plan, selectedDay.dayNumber);
  const suitabilityByStop = new Map((selectedDay.weatherSuitability ?? []).map((entry) => [entry.stopId, entry]));
  const dayWeather = selectedDay.weather;
  // A stop in the "poor" band (< 0.4, matching the red chip) means the day has an
  // outdoor plan the weather is likely to spoil — offer to rain-proof it.
  const needsRainProof = (selectedDay.weatherSuitability ?? []).some((entry) => entry.score < 0.4);

  const dayPanel = (
    <section className="card day-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">{selectedDay.date ?? `Day ${selectedDay.dayNumber}`}</span>
          <h3>{selectedDay.title}</h3>
          <p>{selectedDay.summary}</p>
        </div>
        <div className="day-actions">
          {dayUrl && <a href={dayUrl} target="_blank" rel="noreferrer">Open day route</a>}
          {!ws.readOnly && (
            <button type="button" onClick={() => void ws.proposeLighter(selectedDay.dayNumber)} disabled={ws.compareBusy}>
              {ws.compareBusy ? "Drafting…" : "Suggest lighter day"}
            </button>
          )}
          {!ws.readOnly && needsRainProof && (
            <button type="button" onClick={() => void ws.proposeRainProof(selectedDay.dayNumber)} disabled={ws.compareBusy}>
              {ws.compareBusy ? "Drafting…" : "🌧️ Rain-proof day"}
            </button>
          )}
        </div>
      </div>
      <div className="day-stats">
        <span><strong>{selectedDay.totalActivityMinutes}</strong> activity min</span>
        <span><strong>{selectedDay.totalTransitMinutes}</strong> transit min</span>
        <span><strong>{selectedDay.stops.length}</strong> verified stops</span>
        {dayWeather && (
          <span
            className="day-weather"
            title={`${dayWeather.condition.replace("_", " ")} · ${dayWeather.source === "forecast" ? "forecast (can still change)" : "based on seasonal averages"}`}
          >
            <strong>{dayWeather.highC}° / {dayWeather.lowC}°</strong> {dayWeather.source === "forecast" ? "forecast" : "seasonal avg"}
          </span>
        )}
      </div>
      {selectedDay.warnings.map((warning) => (
        <div className={`inline-warning ${warning.severity}`} key={`${warning.code}-${warning.message}`}>{warning.message}</div>
      ))}
      {ws.comparePlan && (
        <div className="comparison-inline">
          <span>Comparing against <strong>{ws.compareLabel}</strong>. See Routing for the side-by-side metrics.</span>
          {ws.compareKind !== "day" && !ws.readOnly && <button type="button" className="text-button" onClick={ws.applyComparison}>Use this version</button>}
          <button type="button" className="text-button" onClick={ws.clearComparison}>Clear</button>
        </div>
      )}
      <div className="places-list">
        {selectedDay.stops.map((stop, index) => (
          <div key={stop.id}>
            <PlaceCard
              stop={stop}
              index={index}
              selected={ws.selectedStopId === stop.id}
              currency={plan.currency}
              weather={suitabilityByStop.get(stop.id)}
              onSelect={() => ws.selectStop(selectedDay.dayNumber, stop.id)}
            />
            {selectedDay.routeSegments[index] && (
              <button
                type="button"
                className={`route-chip ${ws.selectedSegmentId === selectedDay.routeSegments[index].id ? "selected" : ""}`}
                onClick={() => ws.selectSegment(selectedDay.routeSegments[index])}
              >
                <span>{transportStyle(selectedDay.routeSegments[index].mode).glyph} {transportStyle(selectedDay.routeSegments[index].mode).label}</span>
                <strong>{selectedDay.routeSegments[index].status === "available" ? `${selectedDay.routeSegments[index].durationMinutes} min` : "Route unavailable"}</strong>
                {selectedDay.routeSegments[index].cost && <span className="route-fare">{formatWithHome(selectedDay.routeSegments[index].cost!, plan.currency)}</span>}
                {selectedDay.routeSegments[index].googleMapsUrl && (
                  <a href={selectedDay.routeSegments[index].googleMapsUrl} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>Navigate ↗</a>
                )}
              </button>
            )}
            {selectedDay.mealSlots.filter((slot) => slot.afterStopId === stop.id).map((slot) => (
              <MealSlotCard key={slot.id} slot={slot} currency={plan.currency} />
            ))}
          </div>
        ))}
        {selectedDay.mealSlots
          .filter((slot) => !slot.afterStopId || !selectedDay.stops.some((stop) => stop.id === slot.afterStopId))
          .map((slot) => (
            <MealSlotCard key={slot.id} slot={slot} currency={plan.currency} />
          ))}
      </div>
    </section>
  );

  const mapBlock = (
    <TripMap
      plan={plan}
      viewMode={ws.mapView}
      selectedDayNumber={selectedDay.dayNumber}
      selectedSegmentId={ws.selectedSegmentId}
      selectedStopId={ws.selectedStopId}
      comparePlan={ws.comparePlan}
      compareLabel={ws.compareLabel}
      onViewModeChange={ws.setMapView}
      onSelectDay={ws.setSelectedDay}
      onSelectStop={ws.selectStop}
      onSelectSegment={ws.selectSegment}
    />
  );

  return (
    <div className="activities-layout">
      {!ws.readOnly && (
        <section className="card refine-card">
          <span className="eyebrow">Refine with AI</span>
          <div className="chat-composer">
            <textarea
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              placeholder="Make day 2 more local and less busy, add a vegetarian dinner…"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendRefine();
                }
              }}
            />
            <button type="button" onClick={() => void sendRefine()} disabled={ws.busy === "refine" || !instruction.trim()}>
              {ws.busy === "refine" ? "Thinking…" : "Refine plan"}
            </button>
          </div>
          {reply && <p className="refine-reply" role="status">{reply}</p>}
          {error && <div className="inline-warning warning" role="alert">{error}</div>}
        </section>
      )}

      <div className="activities-toolbar">
        <nav className="day-tabs" aria-label="Itinerary days">
          {plan.days.map((day) => (
            <button
              type="button"
              className={selectedDay.dayNumber === day.dayNumber ? "active" : ""}
              key={day.dayNumber}
              onClick={() => ws.setSelectedDay(day.dayNumber)}
            >
              Day {day.dayNumber}
            </button>
          ))}
        </nav>
        <div className="segmented-control layout-switch" role="group" aria-label="View layout">
          {LAYOUTS.map((option) => (
            <button
              type="button"
              key={option.id}
              className={layout === option.id ? "active" : ""}
              aria-pressed={layout === option.id}
              onClick={() => setLayout(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {layout === "map" ? (
        mapBlock
      ) : layout === "split" ? (
        <div className="activities-split">
          {dayPanel}
          <div className="activities-map">{mapBlock}</div>
        </div>
      ) : (
        dayPanel
      )}
    </div>
  );
}
