import type { ChatMessage, ConsultationResult, MemberRole, TripPlan, TripRequest, TripRequestPatch } from "../schemas";
import type { Fetcher, HttpRequestInit } from "./http";
import type {
  AuthResult,
  BookingProposal,
  CalendarStatus,
  CalendarSyncResult,
  CreatePollInput,
  EventsQuery,
  EventsResponse,
  FeedResponse,
  FollowStats,
  Notification,
  PublicProfile,
  PublicTripResponse,
  WeatherRefreshResult,
  CreateProposalInput,
  CreateTripInput,
  GmailScanResult,
  GmailStatus,
  PreferenceSet,
  Poll,
  ProfilePatch,
  Proposal,
  RefineInput,
  RefineResult,
  SessionInfo,
  TripDetail,
  TripSummary,
  TripVersion,
  UserProfile
} from "./types";

/** A failed API call. `status` is the HTTP status; `code` is the server's `x-error-code` body field when present. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiClientOptions {
  /** Backend origin, e.g. "http://192.168.1.20:3000". */
  baseUrl: string;
  /** The platform's `fetch` (browser/RN/Node/Tauri all qualify). */
  fetch: Fetcher;
  /** Supplies the stored bearer token (AuthTokenPort on native); null when signed out. */
  getToken?: () => string | null | Promise<string | null>;
}

/**
 * The typed client every UI consumes, talking to the existing backend over HTTP with a
 * bearer token (ADR-0004's "shared API client"). It is intentionally small for the first
 * vertical slice — auth + trips — and grows endpoint by endpoint as features are ported.
 */
export interface ApiClient {
  /** Exchange credentials for a bearer token (`POST /api/auth/token`). */
  login(email: string, password: string): Promise<AuthResult>;
  /** Create a local account and sign in, returning a bearer token (`POST /api/auth/token`). */
  register(email: string, password: string, name: string): Promise<AuthResult>;
  /** Exchange a Google ID token (native sign-in) for a bearer token (`POST /api/auth/google/native`). */
  loginWithGoogle(idToken: string): Promise<AuthResult>;
  /** The current session for the stored token. */
  session(): Promise<SessionInfo>;
  /** Revoke the current token server-side. */
  logout(): Promise<void>;
  /** The signed-in user's reusable traveler profile. */
  getProfile(): Promise<UserProfile>;
  /** Update the profile (display name, home city, bio, default preferences). */
  updateProfile(patch: ProfilePatch): Promise<UserProfile>;
  /** The signed-in user's trips, newest first. */
  listTrips(): Promise<TripSummary[]>;
  /** One trip with its full plan and members. */
  getTrip(tripId: string): Promise<TripDetail>;
  /** One conversational planning turn: returns the assistant reply, a request patch, and readiness. */
  consult(messages: ChatMessage[], request: TripRequestPatch): Promise<ConsultationResult>;
  /** Generate a full, verified itinerary from a request (multi-agent; expensive). */
  generatePlan(request: TripRequest): Promise<TripPlan>;
  /** Persist a trip (pass a generated `plan` to save it); returns the created trip. */
  createTrip(input: CreateTripInput): Promise<TripDetail>;
  /** Apply a natural-language instruction to a plan; re-routes only the changed days. */
  refine(input: RefineInput): Promise<RefineResult>;
  /** Update a trip in place (e.g. save a refined `plan`); returns the updated trip. */
  updateTrip(tripId: string, input: CreateTripInput): Promise<TripDetail>;

  // --- Collaboration ---
  /** Join a shared trip by its invite code. */
  joinTrip(inviteCode: string): Promise<TripDetail>;
  /** Change a member's role (owner only). */
  changeMemberRole(tripId: string, userId: string, role: MemberRole): Promise<TripDetail>;
  /** Create a group poll (owner/editor). */
  createPoll(tripId: string, input: CreatePollInput): Promise<Poll>;
  /** Cast or replace this member's vote. */
  votePoll(tripId: string, pollId: string, optionIds: string[]): Promise<Poll>;
  /** Close a poll (owner/editor). */
  closePoll(tripId: string, pollId: string): Promise<Poll>;
  /** Rebuild the itinerary from the whole group's merged preferences (owner/editor). */
  regenerateGroup(tripId: string): Promise<TripDetail>;
  /** Update the signed-in member's per-trip preferences. */
  updateMemberPreferences(tripId: string, patch: Partial<PreferenceSet>): Promise<PreferenceSet>;
  /** A trip's version history, newest first. */
  listVersions(tripId: string): Promise<TripVersion[]>;
  /** Restore a snapshot as the current plan (owner/editor). */
  restoreVersion(tripId: string, versionId: string): Promise<{ restored: boolean; plan: TripPlan }>;
  /** Change proposals on a trip. */
  listProposals(tripId: string): Promise<Proposal[]>;
  /** Submit a proposed plan change. */
  createProposal(tripId: string, input: CreateProposalInput): Promise<Proposal>;
  /** Add a comment to a proposal. */
  commentOnProposal(tripId: string, proposalId: string, text: string): Promise<Proposal>;
  /** Approve (applies it) or reject a proposal (owner/editor). */
  decideProposal(tripId: string, proposalId: string, decision: "approve" | "reject"): Promise<Proposal>;

  // --- Gmail auto-fill ---
  /** Whether the signed-in user has connected Gmail (read-only). */
  gmailStatus(): Promise<GmailStatus>;
  /** Get the Google consent URL to connect Gmail; open it in a browser (native flow). */
  gmailAuthUrl(): Promise<{ authorizationUrl: string }>;
  /** Disconnect Gmail. */
  gmailDisconnect(): Promise<void>;
  /** Scan booking-confirmation emails against a plan; returns proposed updates to review. */
  scanGmail(plan: TripPlan): Promise<GmailScanResult>;
  /** Apply the reviewed proposals to a plan and return the updated plan. */
  applyGmail(plan: TripPlan, proposals: BookingProposal[]): Promise<{ plan: TripPlan }>;

  // --- Google Calendar sync ---
  /** Whether the signed-in user has connected Google Calendar. */
  calendarStatus(): Promise<CalendarStatus>;
  /** Get the Google consent URL to connect Calendar; open it in a browser (native flow). */
  calendarAuthUrl(): Promise<{ authorizationUrl: string }>;
  /** Disconnect Google Calendar. */
  calendarDisconnect(): Promise<void>;
  /**
   * Push the plan's stops & meals to a Google Calendar (idempotent). `scope: "user"` (default)
   * syncs the signed-in user's calendar; `scope: "trip"` syncs every member who has connected.
   */
  syncCalendar(plan: TripPlan, scope?: "user" | "trip"): Promise<CalendarSyncResult>;

  // --- Social (feed, follow, public profiles & trips) ---
  /** The discovery feed: trips from people you follow, plus popular public trips. */
  getFeed(): Promise<FeedResponse>;
  /** A public profile and its owner's public trips. */
  getPublicProfile(userId: string): Promise<PublicProfile>;
  /** A public trip with its full plan (for viewing or cloning). */
  getPublicTrip(tripId: string): Promise<PublicTripResponse>;
  /** Follow a traveler; returns updated follow stats. */
  followUser(userId: string): Promise<FollowStats>;
  /** Unfollow a traveler; returns updated follow stats. */
  unfollowUser(userId: string): Promise<FollowStats>;

  /** Events (Ticketmaster + holidays) near a place, ranked by popularity × your interests. */
  getEvents(query?: EventsQuery): Promise<EventsResponse>;

  // --- Weather ---
  /** Re-fetch forecasts for days now in the forecast window; persists the re-evaluated plan. */
  refreshWeather(tripId: string): Promise<WeatherRefreshResult>;
  /** Swap a rainy day's outdoor activities for weather-resilient ones; returns the new plan. */
  rainProofDay(plan: TripPlan, dayNumber: number): Promise<TripPlan>;

  // --- Notifications ---
  /** The signed-in user's in-app notifications, most recent first. */
  getNotifications(): Promise<Notification[]>;
  /** Mark notifications read — pass ids, or omit to mark all read. */
  markNotificationsRead(ids?: string[]): Promise<{ updated: number }>;
}

export const createApiClient = (options: ApiClientOptions): ApiClient => {
  const base = options.baseUrl.replace(/\/+$/, "");

  const request = async <T>(path: string, init: HttpRequestInit = {}): Promise<T> => {
    const headers: Record<string, string> = { accept: "application/json", ...init.headers };
    if (init.body !== undefined) headers["content-type"] = "application/json";
    const token = options.getToken ? await options.getToken() : null;
    if (token) headers.authorization = `Bearer ${token}`;

    const response = await options.fetch(`${base}${path}`, { ...init, headers });
    const payload = (await response.json().catch(() => null)) as { error?: string; code?: string } | T | null;

    if (!response.ok) {
      const error = payload as { error?: string; code?: string } | null;
      throw new ApiError(error?.error ?? `Request failed with status ${response.status}.`, response.status, error?.code);
    }
    return payload as T;
  };

  return {
    login: (email, password) =>
      request<AuthResult>("/api/auth/token", { method: "POST", body: JSON.stringify({ email, password }) }),
    register: (email, password, name) =>
      request<AuthResult>("/api/auth/token", { method: "POST", body: JSON.stringify({ email, password, name }) }),
    loginWithGoogle: (idToken) =>
      request<AuthResult>("/api/auth/google/native", { method: "POST", body: JSON.stringify({ idToken }) }),
    session: () => request<SessionInfo>("/api/auth/session"),
    logout: () => request<void>("/api/auth/logout", { method: "POST" }),
    getProfile: () => request<UserProfile>("/api/profile"),
    updateProfile: (patch) => request<UserProfile>("/api/profile", { method: "PATCH", body: JSON.stringify(patch) }),
    listTrips: () => request<TripSummary[]>("/api/collaboration/trips"),
    getTrip: (tripId) => request<TripDetail>(`/api/collaboration/trips/${encodeURIComponent(tripId)}`),
    consult: (messages, tripRequest) =>
      request<ConsultationResult>("/api/planner/consult", { method: "POST", body: JSON.stringify({ messages, request: tripRequest }) }),
    generatePlan: (tripRequest) =>
      request<TripPlan>("/api/trips/plan", { method: "POST", body: JSON.stringify(tripRequest) }),
    createTrip: (input) =>
      request<TripDetail>("/api/collaboration/trips", { method: "POST", body: JSON.stringify(input) }),
    refine: (input) =>
      request<RefineResult>("/api/trips/refine", { method: "POST", body: JSON.stringify(input) }),
    updateTrip: (tripId, input) =>
      request<TripDetail>(`/api/collaboration/trips/${encodeURIComponent(tripId)}`, { method: "PATCH", body: JSON.stringify(input) }),

    joinTrip: (inviteCode) =>
      request<TripDetail>("/api/collaboration/trips/join", { method: "POST", body: JSON.stringify({ inviteCode }) }),
    changeMemberRole: (tripId, userId, role) =>
      request<TripDetail>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/members/${encodeURIComponent(userId)}`, { method: "PATCH", body: JSON.stringify({ role }) }),
    createPoll: (tripId, input) =>
      request<Poll>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/polls`, { method: "POST", body: JSON.stringify(input) }),
    votePoll: (tripId, pollId, optionIds) =>
      request<Poll>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/polls/${encodeURIComponent(pollId)}/vote`, { method: "POST", body: JSON.stringify({ optionIds }) }),
    closePoll: (tripId, pollId) =>
      request<Poll>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/polls/${encodeURIComponent(pollId)}/close`, { method: "POST" }),
    regenerateGroup: (tripId) =>
      request<TripDetail>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/generate`, { method: "POST" }),
    updateMemberPreferences: (tripId, patch) =>
      request<PreferenceSet>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/preferences`, { method: "PATCH", body: JSON.stringify(patch) }),
    listVersions: (tripId) =>
      request<TripVersion[]>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/versions`),
    restoreVersion: (tripId, versionId) =>
      request<{ restored: boolean; plan: TripPlan }>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/versions/${encodeURIComponent(versionId)}/restore`, { method: "POST" }),
    listProposals: (tripId) =>
      request<Proposal[]>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/proposals`),
    createProposal: (tripId, input) =>
      request<Proposal>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/proposals`, { method: "POST", body: JSON.stringify(input) }),
    commentOnProposal: (tripId, proposalId, text) =>
      request<Proposal>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/proposals/${encodeURIComponent(proposalId)}/comments`, { method: "POST", body: JSON.stringify({ text }) }),
    decideProposal: (tripId, proposalId, decision) =>
      request<Proposal>(`/api/collaboration/trips/${encodeURIComponent(tripId)}/proposals/${encodeURIComponent(proposalId)}/decide`, { method: "POST", body: JSON.stringify({ decision }) }),

    gmailStatus: () => request<GmailStatus>("/api/gmail/status"),
    gmailAuthUrl: () => request<{ authorizationUrl: string }>("/api/gmail/google/start?mode=native"),
    gmailDisconnect: () => request<void>("/api/gmail/status", { method: "DELETE" }),
    scanGmail: (plan) => request<GmailScanResult>("/api/gmail/scan", { method: "POST", body: JSON.stringify({ plan }) }),
    applyGmail: (plan, proposals) =>
      request<{ plan: TripPlan }>("/api/gmail/apply", { method: "POST", body: JSON.stringify({ plan, proposals }) }),

    calendarStatus: () => request<CalendarStatus>("/api/calendar/status"),
    calendarAuthUrl: () => request<{ authorizationUrl: string }>("/api/calendar/google/start?mode=native"),
    calendarDisconnect: () => request<void>("/api/calendar/status", { method: "DELETE" }),
    syncCalendar: (plan, scope = "user") =>
      request<CalendarSyncResult>("/api/calendar/sync", { method: "POST", body: JSON.stringify({ plan, scope }) }),

    getFeed: () => request<FeedResponse>("/api/feed"),
    getPublicProfile: (userId) => request<PublicProfile>(`/api/social/users/${encodeURIComponent(userId)}`),
    getPublicTrip: (tripId) => request<PublicTripResponse>(`/api/social/trips/${encodeURIComponent(tripId)}`),
    followUser: (userId) => request<FollowStats>("/api/social/follow", { method: "POST", body: JSON.stringify({ userId }) }),
    unfollowUser: (userId) => request<FollowStats>("/api/social/follow", { method: "DELETE", body: JSON.stringify({ userId }) }),

    getEvents: (query = {}) => {
      const parts: string[] = [];
      if (query.near) parts.push(`near=${encodeURIComponent(query.near)}`);
      if (query.start) parts.push(`start=${encodeURIComponent(query.start)}`);
      if (query.end) parts.push(`end=${encodeURIComponent(query.end)}`);
      if (query.categories?.length) parts.push(`categories=${encodeURIComponent(query.categories.join(","))}`);
      if (query.limit) parts.push(`limit=${query.limit}`);
      return request<EventsResponse>(`/api/events${parts.length ? `?${parts.join("&")}` : ""}`);
    },

    refreshWeather: (tripId) =>
      request<WeatherRefreshResult>(`/api/trips/${encodeURIComponent(tripId)}/refresh-weather`, { method: "POST" }),
    rainProofDay: (plan, dayNumber) =>
      request<TripPlan>("/api/trips/rain-proof", { method: "POST", body: JSON.stringify({ plan, dayNumber }) }),

    getNotifications: () => request<Notification[]>("/api/notifications"),
    markNotificationsRead: (ids) =>
      request<{ updated: number }>("/api/notifications/read", { method: "POST", body: JSON.stringify(ids ? { ids } : {}) })
  };
};
