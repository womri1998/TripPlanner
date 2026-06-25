/**
 * Social/discovery shapes. A SocialUser is deliberately leaner than PublicUser
 * (no email) because it is shown to anyone browsing the feed or a profile.
 */

export type SocialUser = {
  id: string;
  name: string;
  image?: string;
  displayName: string;
  homeCity?: string;
  bio?: string;
};

export type FollowStats = {
  followers: number;
  following: number;
  /** Whether the viewer follows this user. */
  isFollowing: boolean;
  /** Whether this user is the viewer. */
  isMe: boolean;
};

export type FeedReason = "followed" | "popular" | "mine";

export type FeedTrip = {
  id: string;
  title: string;
  destination: string;
  visibility: "public" | "private";
  updatedAt: string;
  dayCount: number;
  stopCount: number;
  /** Google photo resource name for a cover image, if the plan has one. */
  coverPhoto?: string;
  author: SocialUser;
  reason: FeedReason;
};

export type FeedResponse = {
  authenticated: boolean;
  /** Recent public trips from people the viewer follows. */
  following: FeedTrip[];
  /** Popular public trips to discover. */
  discover: FeedTrip[];
};

export type PublicProfile = {
  user: SocialUser;
  stats: FollowStats;
  trips: FeedTrip[];
};
