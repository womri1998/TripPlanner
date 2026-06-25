/**
 * Telemetry event model.
 *
 * Every observable thing the backend does is recorded as one of four event
 * kinds, all sharing a common envelope so they can be stored in a single
 * append-only stream and correlated by `requestId`:
 *
 * - `api`      one inbound HTTP request to our own API (counts, latency, status).
 * - `llm`      one call to an LLM provider (tokens + estimated USD cost).
 * - `external` one call to a paid/third-party API (Google Places, Routes, events…).
 * - `error`    a logged error or warning, for debugging.
 */

export type TelemetryKind = "api" | "llm" | "external" | "error";

/** Fields shared by every telemetry event. */
export interface BaseEvent {
  /** Unique id for this event. */
  id: string;
  kind: TelemetryKind;
  /** ISO-8601 timestamp the event occurred. */
  ts: string;
  /** Correlates every event produced while handling one inbound request. */
  requestId?: string;
  /** Logged-in user id, when known. */
  userId?: string;
  /** Logged-in user email, denormalized for readable dashboards. */
  userEmail?: string;
  /** Stable id for the browser/session: `u:<userId>` when logged in, else `anon:<hash>`. */
  sessionId?: string;
  /** Best-effort ISO country code from CDN/proxy headers ("local" in dev). */
  country?: string;
  /** The product feature in play, e.g. "trips.plan", "planner.consult". */
  feature?: string;
}

/** One inbound HTTP request to our own API, with per-request usage rollups. */
export interface ApiEvent extends BaseEvent {
  kind: "api";
  method: string;
  route: string;
  status: number;
  ok: boolean;
  durationMs: number;
  ip?: string;
  userAgent?: string;
  /** Number of LLM calls made while handling this request. */
  llmCalls: number;
  /** Number of third-party API calls made while handling this request. */
  externalCalls: number;
  /** Total LLM tokens consumed by this request. */
  tokensTotal: number;
  /** Estimated USD cost (LLM + external) attributable to this request. */
  costUsd: number;
  errorCode?: string;
}

/** One LLM provider call. */
export interface LlmUsageEvent extends BaseEvent {
  kind: "llm";
  provider: string;
  model: string;
  /** Logical operation, e.g. "trip_consultation", "trip_plan_draft". */
  operation: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
  durationMs: number;
  success: boolean;
  errorCode?: string;
}

/** One call to a paid/third-party API. */
export interface ExternalCallEvent extends BaseEvent {
  kind: "external";
  /** Service identifier, e.g. "google_places", "google_routes", "events". */
  system: string;
  operation: string;
  durationMs: number;
  success: boolean;
  statusCode?: number;
  errorCode?: string;
  costUsd?: number;
}

/** A logged error or warning. */
export interface ErrorEvent extends BaseEvent {
  kind: "error";
  level: "error" | "warning";
  message: string;
  code?: string;
  status?: number;
  stack?: string;
  route?: string;
  method?: string;
  /** Plain-English summary of what happened (from the error catalog). */
  explanation?: string;
  /** What a maintainer should check to resolve it (from the error catalog). */
  hint?: string;
  /** Raw upstream detail, e.g. the message Google/OpenAI/Gemini returned. */
  details?: string;
  /** Arbitrary structured context to aid debugging (reason, email, provider…). */
  context?: Record<string, unknown>;
}

export type TelemetryEvent = ApiEvent | LlmUsageEvent | ExternalCallEvent | ErrorEvent;
