import type { MemberRole, Money, TripPlan, TripRequest, TripRequestPatch } from "../schemas";
import type { PlanDiff } from "../planDiff";

/** Body for creating/updating a trip (`POST`/`PATCH /api/collaboration/trips`); pass a plan to save it. */
export interface CreateTripInput {
  title?: string;
  destination?: string;
  plan?: TripPlan;
  /** The request the plan came from — persist it so refine/regeneration stay preference-faithful. */
  request?: TripRequest;
  visibility?: "public" | "private";
}

/** Body for `POST /api/trips/refine`: an instruction applied to a plan, in the request's context. */
export interface RefineInput {
  request: TripRequestPatch;
  plan: TripPlan;
  instruction: string;
}

/** Result of a refine turn: the updated plan plus the planner's explanation of what changed. */
export interface RefineResult {
  plan: TripPlan;
  assistantMessage: string;
}

/** A signed-in user as the API exposes it (mirrors the server's PublicUser). */
export interface PublicUser {
  id: string;
  email: string;
  name: string;
  image?: string;
  googleLinked: boolean;
  localPasswordEnabled: boolean;
}

/** Result of issuing a bearer token from credentials (`POST /api/auth/token`). */
export interface AuthResult {
  user: PublicUser;
  token: string;
}

/** A traveler's default planning preferences (mirrors the server PreferenceSet). */
export interface PreferenceSet {
  budgetLevel?: "low" | "medium" | "high";
  pace?: "relaxed" | "balanced" | "intense";
  interests: string[];
  foodPreferences: string[];
  /** Cross-trip taste model — not edited on mobile yet. */
  mealHistory: unknown[];
  mealVariety?: number;
  accessibilityNeeds: string[];
  mustSee: string[];
  exclusions: string[];
  notes?: string;
}

/** A reusable traveler profile (`GET /api/profile`). */
export interface UserProfile {
  userId: string;
  displayName: string;
  bio: string;
  homeCity: string;
  avatarUrl?: string;
  defaultPreferences: PreferenceSet;
  photoStorageTier?: "free" | "plus" | "standard" | "pro";
}

/** Partial profile update (`PATCH /api/profile`). */
export interface ProfilePatch {
  displayName?: string;
  bio?: string;
  homeCity?: string;
  avatarUrl?: string;
  defaultPreferences?: Partial<PreferenceSet>;
}

/** Current session as seen by `GET /api/auth/session` (user is null when signed out). */
export interface SessionInfo {
  user: PublicUser | null;
  profile?: UserProfile | null;
}

/** A trip as it appears in the user's list (`GET /api/collaboration/trips`). */
export interface TripSummary {
  id: string;
  title: string;
  destination: string;
  role: MemberRole;
  visibility: "public" | "private";
  hasPlan: boolean;
  memberCount: number;
  openPollCount: number;
  updatedAt: string;
}

/** A trip member as decorated by the server (subset we render on mobile). */
export interface TripMember {
  userId: string;
  role: MemberRole;
  user?: Pick<PublicUser, "id" | "name" | "image">;
  /** This member's per-trip preferences (override their profile defaults; feed the group rebuild). */
  preferences?: PreferenceSet;
}

/** A user as the server attaches it to versions/proposals/comments. */
export interface LeanUser {
  id: string;
  name: string;
  image?: string;
}

/** A snapshot in a trip's version history (`GET /api/collaboration/trips/{id}/versions`). */
export interface TripVersion {
  id: string;
  label: string;
  createdAt: string;
  author: LeanUser | null;
  isCurrent: boolean;
  dayCount: number;
  stopCount: number;
  /** Change vs. the previous snapshot (null for the oldest). */
  diff: PlanDiff | null;
}

export interface ProposalComment {
  id: string;
  text: string;
  createdAt: string;
  user: LeanUser | null;
}

/** A member-submitted change proposal (`GET /api/collaboration/trips/{id}/proposals`). */
export interface Proposal {
  id: string;
  title: string;
  message: string;
  status: "open" | "approved" | "rejected";
  createdAt: string;
  decidedAt?: string;
  author: LeanUser | null;
  decidedBy: LeanUser | null;
  dayCount: number;
  stopCount: number;
  /** Change vs. the trip's current plan. */
  diff: PlanDiff | null;
  comments: ProposalComment[];
}

/** Body for creating a proposal (`POST /api/collaboration/trips/{id}/proposals`): a proposed plan. */
export interface CreateProposalInput {
  title?: string;
  message?: string;
  plan: TripPlan;
}

/** Gmail connection status (`GET /api/gmail/status`). */
export interface GmailStatus {
  connected: boolean;
  googleEmail?: string;
  updatedAt?: string;
}

/** A non-destructive update matched from a booking confirmation email, for the user to review. */
export interface BookingProposal {
  id: string;
  bookingType: string;
  bookingTitle: string;
  targetKind: "stop" | "todo";
  targetId: string;
  targetLabel: string;
  /** Human one-liners describing each change (price, times, confirmation). */
  changes: string[];
  updates: { money?: Money; startTime?: string; endTime?: string; dueDate?: string; note?: string };
}

/** Result of scanning the inbox against a plan (`POST /api/gmail/scan`). */
export interface GmailScanResult {
  scanned: number;
  proposals: BookingProposal[];
  unmatched: unknown[];
  bookings?: unknown[];
}

/** Google Calendar connection status (`GET /api/calendar/status`). */
export interface CalendarStatus {
  connected: boolean;
  googleEmail?: string;
  updatedAt?: string;
}

/** Per-sync event tally. */
export interface CalendarSyncSummary {
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  total: number;
}

/** Result of `POST /api/calendar/sync`: one summary (my calendar) or a per-member map (whole trip). */
export type CalendarSyncResult =
  | { scope: "user"; summary: CalendarSyncSummary }
  | { scope: "trip"; results: Record<string, CalendarSyncSummary | { error: string }> };

/** A traveler as shown in the feed/profiles (leaner than PublicUser — no email). */
export interface SocialUser {
  id: string;
  name: string;
  image?: string;
  displayName: string;
  homeCity?: string;
  bio?: string;
}

export interface FollowStats {
  followers: number;
  following: number;
  isFollowing: boolean;
  isMe: boolean;
}

export type FeedReason = "followed" | "popular" | "mine";

/** A public trip card in the feed/profile. */
export interface FeedTrip {
  id: string;
  title: string;
  destination: string;
  visibility: "public" | "private";
  updatedAt: string;
  dayCount: number;
  stopCount: number;
  coverPhoto?: string;
  author: SocialUser;
  reason: FeedReason;
}

/** The social feed (`GET /api/feed`). */
export interface FeedResponse {
  authenticated: boolean;
  following: FeedTrip[];
  discover: FeedTrip[];
}

/** A public profile with its owner's public trips (`GET /api/social/users/{id}`). */
export interface PublicProfile {
  user: SocialUser;
  stats: FollowStats;
  trips: FeedTrip[];
}

export type EventCategory = "concert" | "festival" | "performing_arts" | "sports" | "holiday" | "expo" | "community" | "other";

/** A "thing happening" to plan a trip around (`GET /api/events`); `fit`/`score` are the server ranking. */
export interface EventItem {
  id: string;
  source: string;
  title: string;
  category: EventCategory;
  start: string;
  end?: string;
  venueName?: string;
  city?: string;
  countryCode?: string;
  coordinates?: { lat: number; lng: number };
  url?: string;
  imageUrl?: string;
  popularity: number;
  popularityEstimated: boolean;
  keywords: string[];
  fit?: number;
  score?: number;
}

export interface EventsResponse {
  events: EventItem[];
  providerName: string;
  countryCode?: string;
  interestsUsed: string[];
  generatedAt: string;
}

export interface EventsQuery {
  /** City / destination free text. */
  near?: string;
  /** ISO date yyyy-mm-dd. */
  start?: string;
  end?: string;
  categories?: EventCategory[];
  limit?: number;
}

/** Outcome of re-fetching a trip's weather (`POST /api/trips/{id}/refresh-weather`). */
export interface WeatherRefreshResult {
  changed: boolean;
  changedDays: number[];
  newlyAtRiskDays: number[];
}

/** An in-app notification (`GET /api/notifications`). Unread when `readAt` is absent. */
export interface Notification {
  id: string;
  userId: string;
  tripId?: string;
  type: string;
  title: string;
  body?: string;
  url?: string;
  actorId?: string;
  createdAt: string;
  readAt?: string;
}

/** A public trip with its full plan, for viewing/cloning (`GET /api/social/trips/{id}`). */
export interface PublicTripResponse {
  trip: {
    id: string;
    title: string;
    destination: string;
    visibility: "public" | "private";
    plan: TripPlan;
    updatedAt: string;
    createdAt: string;
  };
  author: SocialUser | null;
  stats: FollowStats;
}

export type PollKind = "place" | "date" | "budget" | "activity" | "custom";
export interface PollOption {
  id: string;
  label: string;
}
export interface PollVote {
  userId: string;
  optionIds: string[];
  updatedAt: string;
}
/** A group decision poll on a trip. */
export interface Poll {
  id: string;
  tripId: string;
  question: string;
  kind: PollKind;
  multipleChoice: boolean;
  status: "open" | "closed";
  options: PollOption[];
  votes: PollVote[];
  createdBy: string;
  createdAt: string;
  closesAt?: string;
}
/** Body for creating a poll (`POST /api/collaboration/trips/{id}/polls`). */
export interface CreatePollInput {
  question: string;
  kind?: PollKind;
  multipleChoice?: boolean;
  options: string[];
  closesAt?: string;
}

/**
 * Full trip detail (`GET /api/collaboration/trips/{id}`). The `plan` is the canonical
 * {@link TripPlan} from the core schemas — that's what the day/activity screens render.
 * `polls` is left opaque here until the collaboration schemas are themselves promoted to core.
 */
export interface TripDetail {
  id: string;
  title: string;
  destination: string;
  ownerId: string;
  inviteCode: string;
  visibility: "public" | "private";
  plan?: TripPlan;
  /** The request the plan was generated from, when the trip has one. */
  request?: TripRequest;
  members: TripMember[];
  polls: Poll[];
  createdAt: string;
  updatedAt: string;
}
