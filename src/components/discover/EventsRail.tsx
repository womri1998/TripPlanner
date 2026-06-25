"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { EVENT_CATEGORY_META } from "@/src/events/meta";
import { ScoredEvent } from "@/src/events/scoring";

const formatDate = (iso: string): string => {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

/**
 * Discover events rail. Pick a place, see real upcoming events ranked by a blend
 * of general popularity and fit to your profile interests. "Plan around this"
 * seeds the planner with the event's city and date.
 */
export function EventsRail({ onPlanAround }: { onPlanAround?: (destination: string, startDate?: string) => void }): React.ReactElement {
  const { auth } = useAuth();
  const [city, setCity] = useState("");
  const [events, setEvents] = useState<ScoredEvent[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<string>("");
  const autoLoaded = useRef(false);

  const load = useCallback(async (near: string): Promise<void> => {
    setStatus("loading");
    setError(null);
    try {
      const params = new URLSearchParams({ limit: "8" });
      if (near.trim()) params.set("near", near.trim());
      const response = await fetch(`/api/events?${params.toString()}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Couldn't load events.");
      setEvents(data.events ?? []);
      setProvider(data.providerName ?? "");
      setStatus("ready");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setStatus("error");
    }
  }, []);

  // Prefill from the saved home city and load once.
  useEffect(() => {
    const home = auth.profile?.homeCity?.trim();
    if (home && !autoLoaded.current) {
      autoLoaded.current = true;
      setCity(home);
      void load(home);
    }
  }, [auth.profile?.homeCity, load]);

  return (
    <section className="card rail-card events-rail">
      <div className="section-heading">
        <div><span className="eyebrow">Plan around it</span><h3>Exciting events</h3></div>
      </div>
      <form
        className="events-search"
        onSubmit={(event) => {
          event.preventDefault();
          void load(city);
        }}
      >
        <input value={city} onChange={(event) => setCity(event.target.value)} placeholder="City, e.g. Barcelona" aria-label="City for events" />
        <button type="submit" className="secondary-action" disabled={status === "loading"}>{status === "loading" ? "Finding…" : "Find"}</button>
      </form>

      {status === "idle" && <p className="rail-empty">Enter a city to see concerts, sports, festivals, and holidays ranked for you.</p>}
      {status === "error" && (
        <div className="inline-warning warning">
          {error}
          {/TICKETMASTER_API_KEY/.test(error ?? "") && <div className="metric-hint">Set <code>TICKETMASTER_API_KEY</code>, or <code>EVENTS_PROVIDER=mock</code> for offline data.</div>}
        </div>
      )}
      {status === "ready" && events.length === 0 && <p className="rail-empty">No upcoming events found for that place yet.</p>}

      {events.length > 0 && (
        <ul className="event-list">
          {events.map((event) => {
            const meta = EVENT_CATEGORY_META[event.category];
            return (
              <li key={event.id} className="event-card" style={{ ["--event-color" as string]: meta.color }}>
                <div className="event-top">
                  <span className="event-glyph" style={{ background: meta.color }}>{meta.glyph}</span>
                  <div className="event-main">
                    <strong>{event.title}</strong>
                    <small>{formatDate(event.start)}{event.venueName ? ` · ${event.venueName}` : event.city ? ` · ${event.city}` : ""}</small>
                  </div>
                </div>
                <div className="event-pop">
                  <span className="event-pop-track"><span className="event-pop-fill" style={{ width: `${Math.round(event.popularity * 100)}%`, background: meta.color }} /></span>
                  <span className="event-pop-label">{Math.round(event.popularity * 100)}{event.popularityEstimated ? " est." : ""} popularity</span>
                </div>
                {event.reasons.length > 0 && (
                  <div className="event-reasons">
                    {event.reasons.slice(0, 3).map((reason) => <span key={reason} className="event-reason">{reason}</span>)}
                  </div>
                )}
                <div className="event-actions">
                  {onPlanAround && <button type="button" className="text-button" onClick={() => onPlanAround(event.city || city, event.start.slice(0, 10))}>Plan around this</button>}
                  {event.url && <a href={event.url} target="_blank" rel="noreferrer">Details ↗</a>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {provider && status === "ready" && <small className="events-source">Source: {provider}</small>}
    </section>
  );
}
