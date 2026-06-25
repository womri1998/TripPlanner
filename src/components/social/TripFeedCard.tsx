"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FeedTrip } from "@/src/social/types";
import { writeDraft } from "../workspace/draftStore";
import { FollowButton } from "./FollowButton";

const photoUrl = (name: string): string => `/api/places/photo?name=${encodeURIComponent(name)}&maxWidth=900`;
const REASON_LABEL: Record<FeedTrip["reason"], string> = { followed: "Following", popular: "Popular", mine: "Yours" };

const formatDate = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
};

/** A trip card used in the feed, on profiles, and in discovery. */
export function TripFeedCard({ trip, showFollow = true }: { trip: FeedTrip; showFollow?: boolean }): React.ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clone = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/social/trips/${trip.id}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Couldn't open that trip.");
      writeDraft(data.trip.plan);
      router.push("/trips/draft/overview");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(false);
    }
  };

  return (
    <article className="card feed-card">
      {trip.coverPhoto && (
        <Link href={`/trips/${trip.id}/overview`} className="feed-cover">
          <img src={photoUrl(trip.coverPhoto)} alt={`${trip.title} cover`} />
        </Link>
      )}
      <div className="feed-body">
        <div className="feed-author">
          <Link href={`/u/${trip.author.id}`} className="feed-avatar">
            {trip.author.image ? <img src={trip.author.image} alt="" /> : trip.author.displayName.slice(0, 1).toUpperCase()}
          </Link>
          <div className="feed-author-main">
            <Link href={`/u/${trip.author.id}`} className="feed-author-name">{trip.author.displayName}</Link>
            <small>{REASON_LABEL[trip.reason]} · {formatDate(trip.updatedAt)}</small>
          </div>
          {showFollow && <FollowButton userId={trip.author.id} following={trip.reason === "followed"} />}
        </div>

        <Link href={`/trips/${trip.id}/overview`} className="feed-title">
          <span className="eyebrow">{trip.destination}</span>
          <h3>{trip.title}</h3>
        </Link>
        <div className="feed-meta"><span>{trip.dayCount} days</span><span>{trip.stopCount} stops</span></div>

        <div className="feed-actions">
          <Link className="secondary-action" href={`/trips/${trip.id}/overview`}>View</Link>
          <button type="button" className="text-button" disabled={busy} onClick={() => void clone()}>{busy ? "Opening…" : "Use as inspiration"}</button>
        </div>
        {error && <div className="inline-warning warning">{error}</div>}
      </div>
    </article>
  );
}
