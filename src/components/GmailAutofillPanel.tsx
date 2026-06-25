"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { TripPlan } from "@tripplanner/core/schemas";
import { PublicUser } from "../collaboration/schemas";
import { applyProposals, BookingProposal } from "../gmail/matcher";
import { ParsedBooking } from "../gmail/booking";

type Status = { connected: boolean; googleEmail?: string };

/**
 * Connect Gmail (read-only) and scan booking-confirmation emails to auto-fill
 * real prices and reservation/flight/check-in times onto the trip. The user
 * reviews each proposed change before it is applied; nothing is stored.
 */
export function GmailAutofillPanel({ plan, user, onApply }: { plan: TripPlan; user: PublicUser | null; onApply: (plan: TripPlan) => void }): React.ReactElement {
  const pathname = usePathname() ?? "/";
  const [status, setStatus] = useState<Status>({ connected: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [proposals, setProposals] = useState<BookingProposal[] | null>(null);
  const [unmatched, setUnmatched] = useState<ParsedBooking[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const loadStatus = (): void => {
    fetch("/api/gmail/status").then((response) => response.json()).then(setStatus).catch(() => undefined);
  };

  useEffect(() => {
    loadStatus();
  }, [user?.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("gmail") === "connected") {
      loadStatus();
      window.history.replaceState({}, "", window.location.pathname);
    }
    const gmailError = params.get("gmailError");
    if (gmailError) {
      setError(gmailError);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const scan = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/gmail/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Scan failed.");
      setProposals(data.proposals as BookingProposal[]);
      setUnmatched(data.unmatched as ParsedBooking[]);
      setSelected(new Set((data.proposals as BookingProposal[]).map((proposal) => proposal.id)));
      setMessage(`Scanned ${data.scanned} emails — found ${data.proposals.length} match${data.proposals.length === 1 ? "" : "es"}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const apply = (): void => {
    if (!proposals) return;
    const chosen = proposals.filter((proposal) => selected.has(proposal.id));
    if (chosen.length === 0) return;
    onApply(applyProposals(plan, chosen));
    setMessage(`Applied ${chosen.length} update${chosen.length === 1 ? "" : "s"} to the trip.`);
    setProposals(null);
    setUnmatched([]);
  };

  const disconnect = async (): Promise<void> => {
    await fetch("/api/gmail/status", { method: "DELETE" });
    setStatus({ connected: false });
    setProposals(null);
  };

  const toggle = (id: string): void =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const connectHref = `/api/gmail/google/start?returnTo=${encodeURIComponent(pathname)}`;

  return (
    <section className="card gmail-card">
      <div className="section-heading">
        <div><span className="eyebrow">Auto-fill from email</span><h3>Gmail bookings</h3></div>
        {status.connected && <span className="cal-pill connected">Connected</span>}
      </div>
      {error && <div className="inline-warning warning">{error}</div>}
      {message && <div className="account-message">{message}</div>}

      {!user ? (
        <p className="cal-hint">Log in and connect Gmail to auto-fill real prices and reservation/flight/check-in times from your confirmation emails.</p>
      ) : !status.connected ? (
        <>
          <p className="cal-hint">Connect Gmail (read-only) so the planner can read booking confirmations and fill in real prices and times. It only reads confirmation-style emails, never sends or stores them.</p>
          <a className="primary-action" href={connectHref}>Connect Gmail (read-only)</a>
        </>
      ) : (
        <>
          <p className="cal-hint">{status.googleEmail ? `Connected as ${status.googleEmail}. ` : ""}Scan for flight, hotel, car, and reservation confirmations to fill prices and times.</p>
          <div className="cal-actions">
            <button type="button" className="primary-action" onClick={() => void scan()} disabled={busy}>{busy ? "Scanning…" : "Scan inbox for bookings"}</button>
          </div>

          {proposals && proposals.length > 0 && (
            <div className="gmail-proposals">
              {proposals.map((proposal) => (
                <label key={proposal.id} className={`gmail-proposal ${selected.has(proposal.id) ? "selected" : ""}`}>
                  <input type="checkbox" checked={selected.has(proposal.id)} onChange={() => toggle(proposal.id)} />
                  <div>
                    <strong>{proposal.bookingTitle}</strong>
                    <small>→ {proposal.targetLabel}</small>
                    <span className="gmail-changes">{proposal.changes.join(" · ")}</span>
                  </div>
                </label>
              ))}
              <button type="button" className="secondary-action" onClick={apply} disabled={selected.size === 0}>Apply {selected.size} selected</button>
            </div>
          )}
          {proposals && proposals.length === 0 && <p className="metric-hint">No bookings matched this trip’s items.</p>}
          {unmatched.length > 0 && (
            <p className="metric-hint">Also found {unmatched.length} booking{unmatched.length === 1 ? "" : "s"} that didn’t match an itinerary item (e.g. {unmatched[0].title}).</p>
          )}

          <button type="button" className="text-button" onClick={() => void disconnect()}>Disconnect Gmail</button>
        </>
      )}
    </section>
  );
}
