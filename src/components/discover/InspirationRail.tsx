"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FeedTrip } from "@/src/social/types";

/** Compact live preview of recent public trips for the Discover side rail. */
export function InspirationRail(): React.ReactElement {
  const [trips, setTrips] = useState<FeedTrip[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch("/api/social/trips?limit=4")
      .then((response) => response.json())
      .then((data) => setTrips(data.trips ?? []))
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  return (
    <section className="card rail-card">
      <div className="section-heading"><div><span className="eyebrow">Inspiration</span><h3>Travelers’ trips</h3></div><Link className="text-button" href="/feed">All →</Link></div>
      {!loaded ? (
        <p className="rail-empty">Loading…</p>
      ) : trips.length === 0 ? (
        <p className="rail-empty">No public trips yet — plan one (trips are public by default) and it’ll inspire others.</p>
      ) : (
        <ul className="inspiration-list">
          {trips.map((trip) => (
            <li key={trip.id}>
              <Link href={`/trips/${trip.id}/overview`} className="inspiration-row">
                <span className="inspiration-avatar">{trip.author.image ? <img src={trip.author.image} alt="" /> : trip.author.displayName.slice(0, 1).toUpperCase()}</span>
                <span className="inspiration-main"><strong>{trip.title}</strong><small>{trip.destination} · {trip.author.displayName}</small></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
