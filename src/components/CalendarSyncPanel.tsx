"use client";

import { useEffect, useRef, useState } from "react";
import { TripPlan } from "@tripplanner/core/schemas";
import { PublicUser } from "../collaboration/schemas";

type Status = { connected: boolean; googleEmail?: string; updatedAt?: string };
type SyncSummary = { created: number; updated: number; deleted: number; unchanged: number; total: number };

export function CalendarSyncPanel({ plan, user }: { plan: TripPlan; user: PublicUser | null }): React.ReactElement {
  const [status, setStatus] = useState<Status>({ connected: false });
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const lastSynced = useRef<string>("");

  const loadStatus = (): void => {
    fetch("/api/calendar/status").then((response) => response.json()).then(setStatus).catch(() => undefined);
  };

  useEffect(() => {
    loadStatus();
  }, [user?.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("calendar") === "connected") {
      loadStatus();
      window.history.replaceState({}, "", window.location.pathname);
    }
    const calendarError = params.get("calendarError");
    if (calendarError) {
      setError(calendarError);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const sync = async (scope: "user" | "trip"): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/calendar/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, scope })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Calendar sync failed.");
      if (data.summary) setSummary(data.summary);
      lastSynced.current = plan.updatedAt;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  // Keep the calendar in sync after every plan change when the toggle is on.
  useEffect(() => {
    if (!auto || !status.connected) return;
    if (lastSynced.current === plan.updatedAt) return;
    void sync("user");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, status.connected, plan.updatedAt]);

  const connectHref = `/api/calendar/google/start?returnTo=${encodeURIComponent("/")}`;

  return (
    <section className="card calendar-card">
      <div className="section-heading">
        <div>
          <span className="eyebrow">Stay in sync</span>
          <h3>Google Calendar</h3>
        </div>
        {status.connected && <span className="cal-pill connected">Connected</span>}
      </div>
      {error && <div className="inline-warning warning">{error}</div>}
      {!user ? (
        <p className="cal-hint">Log in and connect Google Calendar to push this itinerary to your — and your tripmates&apos; — calendars, and keep them updated as the plan changes.</p>
      ) : !status.connected ? (
        <>
          <p className="cal-hint">Connect Google Calendar to add every stop and meal as a timed event — and keep them updated whenever the plan changes.</p>
          <a className="primary-action" href={connectHref}>Connect Google Calendar</a>
        </>
      ) : (
        <>
          <p className="cal-hint">{status.googleEmail ? `Connected as ${status.googleEmail}. ` : ""}Push the schedule to your calendar and re-sync after edits.</p>
          <div className="cal-actions">
            <button type="button" className="primary-action" onClick={() => void sync("user")} disabled={busy}>
              {busy ? "Syncing…" : "Sync to my calendar"}
            </button>
            <button type="button" className="secondary-action" onClick={() => void sync("trip")} disabled={busy}>
              Sync all tripmates
            </button>
          </div>
          <label className="cal-auto">
            <input type="checkbox" checked={auto} onChange={(event) => setAuto(event.target.checked)} />
            Keep in sync after every change
          </label>
          {summary && (
            <p className="metric-hint">
              Last sync: {summary.created} added · {summary.updated} updated · {summary.deleted} removed · {summary.unchanged} unchanged ({summary.total} events).
            </p>
          )}
          <button
            type="button"
            className="text-button"
            onClick={async () => {
              await fetch("/api/calendar/status", { method: "DELETE" });
              loadStatus();
            }}
          >
            Disconnect
          </button>
        </>
      )}
    </section>
  );
}
