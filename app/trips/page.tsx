"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { ImportTripButton } from "@/src/components/trip/ImportTripButton";
import { TripGridSkeleton } from "@/src/components/feedback/Skeleton";
import { DRAFT_EVENT, readDraft, TripDraft } from "@/src/components/workspace/draftStore";

type TripSummary = {
  id: string;
  title: string;
  destination: string;
  role: string;
  visibility: "public" | "private";
  hasPlan: boolean;
  memberCount: number;
  openPollCount: number;
  updatedAt: string;
};

const formatDate = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
};

export default function MyTripsPage(): React.ReactElement {
  const { auth, openAccount } = useAuth();
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [draft, setDraft] = useState<TripDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sync = (): void => setDraft(readDraft());
    sync();
    window.addEventListener(DRAFT_EVENT, sync);
    return () => window.removeEventListener(DRAFT_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!auth.user) {
      setTrips([]);
      return;
    }
    setLoading(true);
    setError(null);
    fetch("/api/collaboration/trips")
      .then((response) => response.json())
      .then((data) => {
        if (Array.isArray(data)) setTrips(data as TripSummary[]);
        else setError(data.error ?? "Couldn't load your trips.");
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)))
      .finally(() => setLoading(false));
  }, [auth.user]);

  return (
    <div className="trips-page">
      <header className="page-header">
        <div><span className="eyebrow">Your itineraries</span><h1>My trips</h1></div>
        <div className="page-header-actions">
          <Link className="primary-action" href="/">Plan new trip</Link>
          <ImportTripButton />
        </div>
      </header>

      {draft && (
        <section className="card draft-banner">
          <div>
            <span className="eyebrow">Unsaved draft</span>
            <strong>{draft.plan.title}</strong>
            <small>{draft.plan.destination} · saved {formatDate(draft.savedAt)} on this device</small>
          </div>
          <Link className="secondary-action" href="/trips/draft/overview">Open draft</Link>
        </section>
      )}

      {!auth.user ? (
        <section className="card empty-state">
          <span className="eyebrow">Saved trips</span>
          <h2>Log in to keep your trips</h2>
          <p>Sign in to save itineraries to your account, share them, and collaborate with tripmates.</p>
          <button type="button" className="primary-action" onClick={openAccount}>Log in</button>
        </section>
      ) : loading ? (
        <TripGridSkeleton />
      ) : error ? (
        <div className="inline-warning warning">{error}</div>
      ) : trips.length === 0 ? (
        <section className="card empty-state">
          <span className="eyebrow">Saved trips</span>
          <h2>No saved trips yet</h2>
          <p>Plan one from scratch, import a JSON itinerary, or save your current draft.</p>
        </section>
      ) : (
        <div className="trips-grid">
          {trips.map((trip) => (
            <Link key={trip.id} href={`/trips/${trip.id}/overview`} className="card trip-tile">
              <span className="eyebrow">{trip.destination || "Trip"}</span>
              <h3>{trip.title}</h3>
              <div className="trip-tile-meta">
                <span className={`role-badge ${trip.role}`}>{trip.role}</span>
                <span className={`vis-badge ${trip.visibility}`}>{trip.visibility}</span>
                {trip.memberCount > 1 && <span>{trip.memberCount} travelers</span>}
                {trip.openPollCount > 0 && <span>{trip.openPollCount} open polls</span>}
              </div>
              <small className="trip-tile-date">Updated {formatDate(trip.updatedAt)}</small>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
