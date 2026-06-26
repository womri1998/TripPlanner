import { randomBytes, randomUUID } from "node:crypto";
import { tripPlanSchema } from "@tripplanner/core/schemas";
import { TripRequest, tripRequestSchema } from "@tripplanner/core/schemas";
import {
  collaborativeTripSchema,
  memberRoleSchema,
  Poll,
  pollSchema,
  PreferenceSet,
  preferenceSetSchema,
  PublicUser,
  TripVisibility
} from "./schemas";
import { Database, MembershipRecord, readStore, TripRecord, updateStore } from "./store";
import { toPublicUser } from "../auth/session";
import { snapshotVersion } from "./versioning";
import { notifyTripMembers } from "./notifications";

const inviteCode = (): string => randomBytes(5).toString("base64url").replace(/[-_]/g, "").slice(0, 8).toUpperCase();
const emptyPreferences = (): PreferenceSet => ({
  interests: [],
  foodPreferences: [],
  mealHistory: [],
  accessibilityNeeds: [],
  mustSee: [],
  exclusions: []
});

const membership = (database: Database, tripId: string, userId: string): MembershipRecord | undefined =>
  database.memberships.find((candidate) => candidate.tripId === tripId && candidate.userId === userId);

export const requireMembership = (database: Database, tripId: string, userId: string): MembershipRecord => {
  const found = membership(database, tripId, userId);
  if (!found) throw Object.assign(new Error("You are not a member of this trip."), { status: 403, code: "NOT_A_MEMBER" });
  return found;
};

export const requireRole = (record: MembershipRecord, allowed: MembershipRecord["role"][]): void => {
  if (!allowed.includes(record.role)) throw Object.assign(new Error("Your trip role does not allow this action."), { status: 403, code: "INSUFFICIENT_PERMISSION" });
};

const decorateTrip = (database: Database, trip: TripRecord) => collaborativeTripSchema.parse({
  ...trip,
  members: database.memberships.filter((item) => item.tripId === trip.id).map((item) => ({
    ...item,
    user: toPublicUser(database.users.find((user) => user.id === item.userId)!)
  })),
  polls: database.polls.filter((poll) => poll.tripId === trip.id)
});

export const listTripsForUser = async (userId: string) =>
  readStore((database) => database.memberships
    .filter((item) => item.userId === userId)
    .map((item) => {
      const trip = database.trips.find((candidate) => candidate.id === item.tripId)!;
      return {
        id: trip.id,
        title: trip.title,
        destination: trip.destination,
        role: item.role,
        visibility: trip.visibility ?? "public",
        hasPlan: Boolean(trip.plan),
        memberCount: database.memberships.filter((member) => member.tripId === trip.id).length,
        openPollCount: database.polls.filter((poll) => poll.tripId === trip.id && poll.status === "open").length,
        updatedAt: trip.updatedAt
      };
    })
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)));

export const createCollaborativeTrip = async (userId: string, input: unknown) =>
  updateStore((database) => {
    const body = input as { title?: string; destination?: string; plan?: unknown; request?: unknown; visibility?: TripVisibility };
    const plan = body.plan ? tripPlanSchema.parse(body.plan) : undefined;
    const request = body.request ? tripRequestSchema.parse(body.request) : undefined;
    const profile = database.profiles.find((candidate) => candidate.userId === userId);
    const now = new Date().toISOString();
    const trip: TripRecord = {
      id: randomUUID(),
      title: body.title?.trim() || plan?.title || "Untitled trip",
      destination: body.destination?.trim() || plan?.destination || request?.destination || "",
      ownerId: userId,
      inviteCode: inviteCode(),
      visibility: body.visibility === "private" ? "private" : "public",
      plan,
      request,
      createdAt: now,
      updatedAt: now
    };
    database.trips.push(trip);
    database.memberships.push({
      tripId: trip.id,
      userId,
      role: "owner",
      joinedAt: now,
      preferences: profile?.defaultPreferences ?? emptyPreferences()
    });
    if (plan) snapshotVersion(database, trip.id, plan, userId, "Created");
    return decorateTrip(database, trip);
  });

export const getCollaborativeTrip = async (userId: string, tripId: string) =>
  readStore((database) => {
    requireMembership(database, tripId, userId);
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    return decorateTrip(database, trip);
  });

export const updateCollaborativeTrip = async (userId: string, tripId: string, input: unknown) =>
  updateStore((database) => {
    requireRole(requireMembership(database, tripId, userId), ["owner", "editor"]);
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    const body = input as { title?: string; destination?: string; plan?: unknown; request?: unknown; visibility?: TripVisibility };
    if (typeof body.title === "string" && body.title.trim()) trip.title = body.title.trim();
    if (typeof body.destination === "string") trip.destination = body.destination.trim();
    if (body.visibility === "public" || body.visibility === "private") trip.visibility = body.visibility;
    if (body.plan) trip.plan = tripPlanSchema.parse(body.plan);
    if (body.request) trip.request = tripRequestSchema.parse(body.request);
    trip.updatedAt = new Date().toISOString();
    if (body.plan && trip.plan) snapshotVersion(database, trip.id, trip.plan, userId, "Updated");
    return decorateTrip(database, trip);
  });

const GOOGLE_PHOTOS_HOSTS = ["photos.google.com", "photos.app.goo.gl"];

/** Accept only a Google Photos shared-album https link (keeps notifications from carrying arbitrary URLs). */
const parseAlbumUrl = (raw: unknown): string => {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) throw Object.assign(new Error("Paste your Google Photos shared-album link."), { status: 400, code: "INVALID_ALBUM_URL" });
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Object.assign(new Error("That doesn't look like a valid link."), { status: 400, code: "INVALID_ALBUM_URL" });
  }
  const ok = url.protocol === "https:" && GOOGLE_PHOTOS_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  if (!ok) throw Object.assign(new Error("Paste a Google Photos shared-album link (photos.google.com or photos.app.goo.gl)."), { status: 400, code: "INVALID_ALBUM_URL" });
  return url.toString();
};

/**
 * Open the trip's shared Google Photos album. Any member may trigger it, but it
 * opens exactly once per group: the first call links the album and notifies every
 * other member; later calls are rejected (no re-open, no notification spam). The
 * once-only guarantee holds under concurrent clicks because updateStore serializes.
 */
export const openSharedAlbum = async (userId: string, tripId: string, input: unknown) =>
  updateStore((database) => {
    requireMembership(database, tripId, userId);
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    if (trip.googlePhotosAlbumUrl) throw Object.assign(new Error("A shared album is already open for this trip."), { status: 409, code: "ALBUM_ALREADY_OPEN" });
    const url = parseAlbumUrl((input as { url?: unknown }).url);
    const now = new Date().toISOString();
    trip.googlePhotosAlbumUrl = url;
    trip.albumOpenedBy = userId;
    trip.albumOpenedAt = now;
    trip.updatedAt = now;
    const opener = database.users.find((candidate) => candidate.id === userId);
    notifyTripMembers(database, {
      tripId,
      type: "album_opened",
      title: `${opener?.name ?? "A traveller"} opened the shared photo album`,
      body: `Add and browse “${trip.title}” photos together on Google Photos.`,
      url: `/trips/${tripId}/photos`,
      actorId: userId,
      excludeActor: true
    });
    return decorateTrip(database, trip);
  });

/** Owner/editor may unlink the album, which re-enables a fresh open (no notification). */
export const clearSharedAlbum = async (userId: string, tripId: string) =>
  updateStore((database) => {
    requireRole(requireMembership(database, tripId, userId), ["owner", "editor"]);
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    trip.googlePhotosAlbumUrl = undefined;
    trip.albumOpenedBy = undefined;
    trip.albumOpenedAt = undefined;
    trip.updatedAt = new Date().toISOString();
    return decorateTrip(database, trip);
  });

export const joinCollaborativeTrip = async (userId: string, codeInput: string) =>
  updateStore((database) => {
    const code = codeInput.trim().toUpperCase();
    const trip = database.trips.find((candidate) => candidate.inviteCode === code);
    if (!trip) throw Object.assign(new Error("Invite code is invalid."), { status: 404, code: "INVALID_INVITE" });
    if (!membership(database, trip.id, userId)) {
      const profile = database.profiles.find((candidate) => candidate.userId === userId);
      database.memberships.push({
        tripId: trip.id,
        userId,
        role: "voter",
        joinedAt: new Date().toISOString(),
        preferences: profile?.defaultPreferences ?? emptyPreferences()
      });
    }
    return decorateTrip(database, trip);
  });

export const changeMemberRole = async (actingUserId: string, tripId: string, targetUserId: string, roleInput: unknown) =>
  updateStore((database) => {
    requireRole(requireMembership(database, tripId, actingUserId), ["owner"]);
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    if (targetUserId === trip.ownerId) throw Object.assign(new Error("The trip owner role cannot be changed."), { status: 400 });
    const target = requireMembership(database, tripId, targetUserId);
    const role = memberRoleSchema.exclude(["owner"]).parse(roleInput);
    target.role = role;
    trip.updatedAt = new Date().toISOString();
    return decorateTrip(database, trip);
  });

export const updateMemberPreferences = async (userId: string, tripId: string, input: unknown) =>
  updateStore((database) => {
    const record = requireMembership(database, tripId, userId);
    record.preferences = preferenceSetSchema.parse({ ...record.preferences, ...(input as object) });
    const trip = database.trips.find((candidate) => candidate.id === tripId)!;
    trip.updatedAt = new Date().toISOString();
    return record.preferences;
  });

export const createPoll = async (userId: string, tripId: string, input: unknown): Promise<Poll> =>
  updateStore((database) => {
    requireRole(requireMembership(database, tripId, userId), ["owner", "editor"]);
    const body = input as {
      question?: string;
      kind?: Poll["kind"];
      multipleChoice?: boolean;
      options?: string[];
      closesAt?: string;
    };
    const poll = pollSchema.parse({
      id: randomUUID(),
      tripId,
      question: body.question,
      kind: body.kind ?? "custom",
      multipleChoice: Boolean(body.multipleChoice),
      status: "open",
      options: (body.options ?? []).map((label) => ({ id: randomUUID(), label: label.trim() })).filter((option) => option.label),
      votes: [],
      createdBy: userId,
      createdAt: new Date().toISOString(),
      closesAt: body.closesAt || undefined
    });
    database.polls.push(poll);
    return poll;
  });

export const voteInPoll = async (userId: string, tripId: string, pollId: string, optionIdsInput: unknown): Promise<Poll> =>
  updateStore((database) => {
    requireRole(requireMembership(database, tripId, userId), ["owner", "editor", "voter"]);
    const poll = database.polls.find((candidate) => candidate.id === pollId && candidate.tripId === tripId);
    if (!poll) throw Object.assign(new Error("Poll not found."), { status: 404 });
    if (poll.status !== "open" || (poll.closesAt && new Date(poll.closesAt) <= new Date())) {
      throw Object.assign(new Error("This poll is closed."), { status: 409 });
    }
    const optionIds = Array.isArray(optionIdsInput) ? optionIdsInput.map(String) : [];
    if (!poll.multipleChoice && optionIds.length !== 1) throw Object.assign(new Error("Choose exactly one option."), { status: 400 });
    if (poll.multipleChoice && optionIds.length < 1) throw Object.assign(new Error("Choose at least one option."), { status: 400 });
    if (optionIds.some((id) => !poll.options.some((option) => option.id === id))) throw Object.assign(new Error("A selected poll option is invalid."), { status: 400 });
    poll.votes = poll.votes.filter((vote) => vote.userId !== userId);
    poll.votes.push({ userId, optionIds: [...new Set(optionIds)], updatedAt: new Date().toISOString() });
    return poll;
  });

export const closePoll = async (userId: string, tripId: string, pollId: string): Promise<Poll> =>
  updateStore((database) => {
    requireRole(requireMembership(database, tripId, userId), ["owner", "editor"]);
    const poll = database.polls.find((candidate) => candidate.id === pollId && candidate.tripId === tripId);
    if (!poll) throw Object.assign(new Error("Poll not found."), { status: 404 });
    poll.status = "closed";
    return poll;
  });

export const getGroupPlanningRequest = async (userId: string, tripId: string): Promise<TripRequest> =>
  readStore((database) => {
    requireRole(requireMembership(database, tripId, userId), ["owner", "editor"]);
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    const members = database.memberships.filter((candidate) => candidate.tripId === tripId);
    const groupPreferences = members.map((member) => {
      const memberUser = database.users.find((candidate) => candidate.id === member.userId)!;
      return { userId: member.userId, name: memberUser.name, ...member.preferences };
    });
    const union = (selector: (preferences: PreferenceSet) => string[]): string[] =>
      [...new Set(members.flatMap((member) => selector(member.preferences)))];
    return tripRequestSchema.parse({
      destination: trip.destination || trip.plan?.destination,
      numberOfDays: trip.plan?.days.length ?? 3,
      travelers: members.length,
      transportation: "mixed",
      interests: union((preferences) => preferences.interests),
      foodPreferences: union((preferences) => preferences.foodPreferences),
      accessibilityNeeds: union((preferences) => preferences.accessibilityNeeds),
      mustSee: union((preferences) => preferences.mustSee),
      exclusions: union((preferences) => preferences.exclusions),
      constraints: members.flatMap((member) => member.preferences.notes ? [`${database.users.find((user) => user.id === member.userId)?.name}: ${member.preferences.notes}`] : []),
      groupPreferences
    });
  });

export const pollResults = (poll: Poll): Array<{ optionId: string; label: string; votes: number; voters: PublicUser[] }> =>
  poll.options.map((option) => ({
    optionId: option.id,
    label: option.label,
    votes: poll.votes.filter((vote) => vote.optionIds.includes(option.id)).length,
    voters: []
  }));
