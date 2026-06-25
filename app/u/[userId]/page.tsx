"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { FollowButton } from "@/src/components/social/FollowButton";
import { TripFeedCard } from "@/src/components/social/TripFeedCard";
import { PublicProfile } from "@/src/social/types";

export default function ProfilePage(): React.ReactElement {
  const params = useParams();
  const userId = Array.isArray(params?.userId) ? params.userId[0] : params?.userId ?? "";
  const { auth } = useAuth();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    fetch(`/api/social/users/${userId}`)
      .then((response) => response.json())
      .then((data: PublicProfile & { error?: string }) => {
        if (data.error) setError(data.error);
        else setProfile(data);
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)))
      .finally(() => setLoading(false));
  }, [userId, auth.user]);

  if (loading) return <div className="workspace-state">Loading profile…</div>;
  if (error || !profile) return <div className="inline-warning warning">{error ?? "Profile not found."}</div>;

  const { user, stats, trips } = profile;

  return (
    <div className="profile-page">
      <header className="card profile-header">
        <div className="profile-avatar">{user.image ? <img src={user.image} alt="" /> : user.displayName.slice(0, 1).toUpperCase()}</div>
        <div className="profile-info">
          <h1>{user.displayName}</h1>
          {user.homeCity && <p className="profile-home">📍 {user.homeCity}</p>}
          {user.bio && <p className="profile-bio">{user.bio}</p>}
          <div className="profile-stats">
            <span><strong>{stats.followers}</strong> followers</span>
            <span><strong>{stats.following}</strong> following</span>
            <span><strong>{trips.length}</strong> public trips</span>
          </div>
        </div>
        {!stats.isMe && <FollowButton userId={user.id} following={stats.isFollowing} />}
      </header>

      <section className="feed-section">
        <h2>{stats.isMe ? "Your public trips" : "Public trips"}</h2>
        {trips.length > 0 ? (
          <div className="feed-grid">{trips.map((trip) => <TripFeedCard key={trip.id} trip={trip} showFollow={false} />)}</div>
        ) : (
          <p className="rail-empty">No public trips yet.</p>
        )}
      </section>
    </div>
  );
}
