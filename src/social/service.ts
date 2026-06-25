import { TripPlan } from "@tripplanner/core/schemas";
import { Database, readStore, TripRecord, updateStore } from "../collaboration/store";
import { FeedReason, FeedResponse, FeedTrip, FollowStats, PublicProfile, SocialUser } from "./types";

const DISCOVER_LIMIT = 12;

const socialUser = (database: Database, userId: string): SocialUser | null => {
  const user = database.users.find((candidate) => candidate.id === userId);
  if (!user) return null;
  const profile = database.profiles.find((candidate) => candidate.userId === userId);
  return {
    id: user.id,
    name: user.name,
    image: user.image ?? profile?.avatarUrl,
    displayName: profile?.displayName?.trim() || user.name,
    homeCity: profile?.homeCity?.trim() || undefined,
    bio: profile?.bio?.trim() || undefined
  };
};

const coverPhotoOf = (plan: TripPlan): string | undefined => {
  for (const day of plan.days) {
    for (const stop of day.stops) {
      if (stop.photos[0]?.name) return stop.photos[0].name;
    }
  }
  return undefined;
};

const isPublic = (trip: TripRecord): boolean => (trip.visibility ?? "public") === "public";

const followerCount = (database: Database, userId: string): number =>
  database.follows.filter((follow) => follow.followeeId === userId).length;

const feedTrip = (database: Database, trip: TripRecord, reason: FeedReason): FeedTrip | null => {
  if (!trip.plan) return null;
  const author = socialUser(database, trip.ownerId);
  if (!author) return null;
  return {
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    visibility: isPublic(trip) ? "public" : "private",
    updatedAt: trip.updatedAt,
    dayCount: trip.plan.days.length,
    stopCount: trip.plan.days.reduce((sum, day) => sum + day.stops.length, 0),
    coverPhoto: coverPhotoOf(trip.plan),
    author,
    reason
  };
};

const byRecency = (left: { updatedAt: string }, right: { updatedAt: string }): number => right.updatedAt.localeCompare(left.updatedAt);

export const followUser = async (actingUserId: string, targetUserId: string): Promise<FollowStats> =>
  updateStore((database) => {
    if (actingUserId === targetUserId) throw Object.assign(new Error("You can't follow yourself."), { status: 400, code: "INVALID_FOLLOW" });
    if (!database.users.some((user) => user.id === targetUserId)) throw Object.assign(new Error("User not found."), { status: 404 });
    if (!database.follows.some((follow) => follow.followerId === actingUserId && follow.followeeId === targetUserId)) {
      database.follows.push({ followerId: actingUserId, followeeId: targetUserId, createdAt: new Date().toISOString() });
    }
    return computeStats(database, targetUserId, actingUserId);
  });

export const unfollowUser = async (actingUserId: string, targetUserId: string): Promise<FollowStats> =>
  updateStore((database) => {
    database.follows = database.follows.filter((follow) => !(follow.followerId === actingUserId && follow.followeeId === targetUserId));
    return computeStats(database, targetUserId, actingUserId);
  });

const computeStats = (database: Database, userId: string, viewerId?: string): FollowStats => ({
  followers: database.follows.filter((follow) => follow.followeeId === userId).length,
  following: database.follows.filter((follow) => follow.followerId === userId).length,
  isFollowing: Boolean(viewerId) && database.follows.some((follow) => follow.followerId === viewerId && follow.followeeId === userId),
  isMe: viewerId === userId
});

export const getPublicProfile = async (userId: string, viewerId?: string): Promise<PublicProfile> =>
  readStore((database) => {
    const user = socialUser(database, userId);
    if (!user) throw Object.assign(new Error("User not found."), { status: 404 });
    const trips = database.trips
      .filter((trip) => trip.ownerId === userId && isPublic(trip) && trip.plan)
      .sort(byRecency)
      .flatMap((trip) => {
        const item = feedTrip(database, trip, viewerId === userId ? "mine" : "popular");
        return item ? [item] : [];
      });
    return { user, stats: computeStats(database, userId, viewerId), trips };
  });

export const getFeed = async (viewerId?: string): Promise<FeedResponse> =>
  readStore((database) => {
    const followeeIds = viewerId
      ? new Set(database.follows.filter((follow) => follow.followerId === viewerId).map((follow) => follow.followeeId))
      : new Set<string>();

    const publicWithPlan = database.trips.filter((trip) => isPublic(trip) && trip.plan);

    const following = publicWithPlan
      .filter((trip) => followeeIds.has(trip.ownerId))
      .sort(byRecency)
      .flatMap((trip) => {
        const item = feedTrip(database, trip, "followed");
        return item ? [item] : [];
      });

    const followingIds = new Set(following.map((item) => item.id));
    const discover = publicWithPlan
      .filter((trip) => trip.ownerId !== viewerId && !followingIds.has(trip.id))
      .sort((left, right) => followerCount(database, right.ownerId) - followerCount(database, left.ownerId) || byRecency(left, right))
      .slice(0, DISCOVER_LIMIT)
      .flatMap((trip) => {
        const item = feedTrip(database, trip, "popular");
        return item ? [item] : [];
      });

    return { authenticated: Boolean(viewerId), following, discover };
  });

export const listDiscoverTrips = async (viewerId: string | undefined, limit = 6): Promise<FeedTrip[]> =>
  readStore((database) =>
    database.trips
      .filter((trip) => isPublic(trip) && trip.plan && trip.ownerId !== viewerId)
      .sort((left, right) => followerCount(database, right.ownerId) - followerCount(database, left.ownerId) || byRecency(left, right))
      .slice(0, limit)
      .flatMap((trip) => {
        const item = feedTrip(database, trip, "popular");
        return item ? [item] : [];
      })
  );

export const getPublicTrip = async (tripId: string, viewerId?: string) =>
  readStore((database) => {
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    const member = Boolean(viewerId) && database.memberships.some((membership) => membership.tripId === tripId && membership.userId === viewerId);
    if (!isPublic(trip) && !member) throw Object.assign(new Error("This trip is private."), { status: 403, code: "TRIP_PRIVATE" });
    if (!trip.plan) throw Object.assign(new Error("This trip has no itinerary yet."), { status: 404 });
    return {
      trip: {
        id: trip.id,
        title: trip.title,
        destination: trip.destination,
        visibility: isPublic(trip) ? "public" : "private",
        plan: trip.plan,
        updatedAt: trip.updatedAt,
        createdAt: trip.createdAt
      },
      author: socialUser(database, trip.ownerId),
      stats: computeStats(database, trip.ownerId, viewerId)
    };
  });

export const getFollowStats = async (userId: string, viewerId?: string): Promise<FollowStats> =>
  readStore((database) => {
    if (!database.users.some((user) => user.id === userId)) throw Object.assign(new Error("User not found."), { status: 404 });
    return computeStats(database, userId, viewerId);
  });
