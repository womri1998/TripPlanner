"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { TripFeedCard } from "@/src/components/social/TripFeedCard";
import { FeedGridSkeleton } from "@/src/components/feedback/Skeleton";
import { FeedResponse } from "@/src/social/types";

export default function FeedPage(): React.ReactElement {
  const { auth, openAccount } = useAuth();
  const [feed, setFeed] = useState<FeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch("/api/feed")
      .then((response) => response.json())
      .then((data: FeedResponse & { error?: string }) => {
        if (data.error) setError(data.error);
        else setFeed(data);
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)))
      .finally(() => setLoading(false));
  }, [auth.user]);

  return (
    <div className="feed-page">
      <header className="page-header">
        <div><span className="eyebrow">Social</span><h1>Feed</h1></div>
        <Link className="primary-action" href="/">Plan a trip</Link>
      </header>

      {loading && <FeedGridSkeleton />}
      {error && <div className="inline-warning warning">{error}</div>}

      {feed && (
        <>
          {feed.authenticated ? (
            <section className="feed-section">
              <h2>From people you follow</h2>
              {feed.following.length > 0 ? (
                <div className="feed-grid">{feed.following.map((trip) => <TripFeedCard key={trip.id} trip={trip} />)}</div>
              ) : (
                <p className="rail-empty">You’re not following anyone with public trips yet. Discover travelers below and follow them to fill this in.</p>
              )}
            </section>
          ) : (
            <section className="card empty-state">
              <span className="eyebrow">Social</span>
              <h2>Follow travelers to build your feed</h2>
              <p>Log in to follow people and watch their newly planned and updated trips appear here.</p>
              <button type="button" className="primary-action" onClick={openAccount}>Log in</button>
            </section>
          )}

          <section className="feed-section">
            <h2>Discover</h2>
            {feed.discover.length > 0 ? (
              <div className="feed-grid">{feed.discover.map((trip) => <TripFeedCard key={trip.id} trip={trip} />)}</div>
            ) : (
              <p className="rail-empty">No public trips to discover yet. Trips are public by default — plan one and it’ll appear here for others.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
