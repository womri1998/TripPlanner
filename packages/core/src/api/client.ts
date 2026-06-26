import type { ChatMessage, ConsultationResult, TripPlan, TripRequest, TripRequestPatch } from "../schemas";
import type { Fetcher, HttpRequestInit } from "./http";
import type { AuthResult, CreateTripInput, ProfilePatch, RefineInput, RefineResult, SessionInfo, TripDetail, TripSummary, UserProfile } from "./types";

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
      request<TripDetail>(`/api/collaboration/trips/${encodeURIComponent(tripId)}`, { method: "PATCH", body: JSON.stringify(input) })
  };
};
