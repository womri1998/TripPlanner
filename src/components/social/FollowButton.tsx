"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { FollowStats } from "@/src/social/types";

/** Optimistic follow/unfollow toggle. Hidden when viewing your own profile. */
export function FollowButton({
  userId,
  following,
  onChange
}: {
  userId: string;
  following: boolean;
  onChange?: (following: boolean, stats: FollowStats) => void;
}): React.ReactElement | null {
  const { auth, openAccount } = useAuth();
  const [isFollowing, setIsFollowing] = useState(following);
  const [busy, setBusy] = useState(false);

  useEffect(() => setIsFollowing(following), [following]);

  if (auth.user && auth.user.id === userId) return null;

  const toggle = async (): Promise<void> => {
    if (!auth.user) {
      openAccount();
      return;
    }
    const next = !isFollowing;
    setBusy(true);
    setIsFollowing(next); // optimistic
    try {
      const response = await fetch("/api/social/follow", {
        method: next ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Request failed.");
      onChange?.(next, data as FollowStats);
    } catch {
      setIsFollowing(!next); // revert
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className={`follow-btn ${isFollowing ? "following" : ""}`} disabled={busy} onClick={() => void toggle()}>
      {isFollowing ? "Following" : "Follow"}
    </button>
  );
}
