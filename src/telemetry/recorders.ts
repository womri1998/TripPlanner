import { randomUUID } from "node:crypto";
import { addRollup, getContext } from "./context";
import { describeError } from "./errorCatalog";
import { estimateLlmCostUsd } from "./pricing";
import { recordEvent } from "./store";
import {
  ApiEvent,
  BaseEvent,
  ErrorEvent,
  ExternalCallEvent,
  LlmUsageEvent,
  TelemetryKind
} from "./types";

/** Build the shared envelope, pulling identity/feature from the active request. */
const base = (kind: TelemetryKind): BaseEvent => {
  const context = getContext();
  return {
    id: randomUUID(),
    kind,
    ts: new Date().toISOString(),
    requestId: context?.requestId,
    userId: context?.userId,
    userEmail: context?.userEmail,
    sessionId: context?.sessionId,
    country: context?.country,
    feature: context?.feature
  };
};

export interface LlmUsageInput {
  provider: string;
  model: string;
  operation: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens?: number;
  durationMs: number;
  success: boolean;
  errorCode?: string;
  /** Override the estimated cost (otherwise derived from the model + tokens). */
  costUsd?: number;
}

/** Record one LLM call and fold its tokens/cost into the request rollup. */
export const recordLlmUsage = (input: LlmUsageInput): void => {
  const totalTokens = input.totalTokens ?? input.promptTokens + input.completionTokens;
  const costUsd = input.costUsd ?? estimateLlmCostUsd(input.model, input.promptTokens, input.completionTokens);
  addRollup({ llmCalls: 1, tokensTotal: totalTokens, costUsd });
  recordEvent({
    ...base("llm"),
    kind: "llm",
    provider: input.provider,
    model: input.model,
    operation: input.operation,
    promptTokens: input.promptTokens,
    completionTokens: input.completionTokens,
    totalTokens,
    costUsd,
    durationMs: input.durationMs,
    success: input.success,
    errorCode: input.errorCode
  } satisfies LlmUsageEvent);
};

export interface ExternalCallInput {
  system: string;
  operation: string;
  durationMs: number;
  success: boolean;
  statusCode?: number;
  errorCode?: string;
  costUsd?: number;
}

/** Record one third-party API call and fold it into the request rollup. */
export const recordExternalCall = (input: ExternalCallInput): void => {
  addRollup({ externalCalls: 1, costUsd: input.costUsd ?? 0 });
  recordEvent({
    ...base("external"),
    kind: "external",
    system: input.system,
    operation: input.operation,
    durationMs: input.durationMs,
    success: input.success,
    statusCode: input.statusCode,
    errorCode: input.errorCode,
    costUsd: input.costUsd
  } satisfies ExternalCallEvent);
};

/** Record a completed inbound API request. */
export const recordApiEvent = (input: Omit<ApiEvent, keyof BaseEvent | "kind">): void => {
  recordEvent({ ...base("api"), kind: "api", ...input } satisfies ApiEvent);
};

export interface LogErrorInput {
  /** The thrown value; its message/stack/code/details are extracted when present. */
  error?: unknown;
  message?: string;
  code?: string;
  status?: number;
  level?: ErrorEvent["level"];
  route?: string;
  method?: string;
  /** Raw upstream detail (e.g. Google/LLM response text). */
  details?: string;
  /** Structured debug context (reason, email, provider, …). Never include secrets. */
  context?: Record<string, unknown>;
}

const errorMessage = (error: unknown, fallback?: string): string =>
  error instanceof Error ? error.message : typeof error === "string" ? error : fallback ?? "Unknown error";

const errorField = <T>(error: unknown, field: string): T | undefined =>
  typeof error === "object" && error !== null && field in error
    ? ((error as Record<string, unknown>)[field] as T)
    : undefined;

/**
 * Record an error/warning for debugging.
 *
 * The terse `code` + `message` are enriched into a human-readable record: a
 * plain-English `explanation` and a `hint` (from the error catalog), the raw
 * upstream `details`, and structured `context`. Errors carry an optional
 * `logMessage`/`logContext`/`reason`/`details` so a throw site can show the user
 * a safe message while logging the real cause (e.g. login failures).
 *
 * De-duplicated per request by `code + message`, so the same failure isn't
 * logged twice while distinct failures are all kept.
 */
export const logError = (input: LogErrorInput): void => {
  const { error } = input;
  const code = input.code ?? errorField<string>(error, "code");
  const status = input.status ?? errorField<number>(error, "status");
  // Prefer an explicit log-only message over the (possibly sanitized) user message.
  const message = input.message ?? errorField<string>(error, "logMessage") ?? errorMessage(error);

  const context = getContext();
  const signature = `${code ?? ""}:${message}`;
  if (context) {
    if (context.rollup.loggedErrors.has(signature)) return;
    context.rollup.loggedErrors.add(signature);
  }

  const { title, explanation, hint } = describeError(code, status);
  const reason = errorField<string>(error, "reason");
  const mergedContext: Record<string, unknown> = {
    ...errorField<Record<string, unknown>>(error, "logContext"),
    ...input.context,
    ...(reason ? { reason } : {})
  };

  recordEvent({
    ...base("error"),
    kind: "error",
    level: input.level ?? (status !== undefined && status < 500 ? "warning" : "error"),
    message: `${title}: ${message}`,
    code,
    status,
    stack: error instanceof Error ? error.stack : undefined,
    route: input.route ?? context?.route,
    method: input.method ?? context?.method,
    explanation,
    hint,
    details: input.details ?? errorField<string>(error, "details"),
    context: Object.keys(mergedContext).length ? mergedContext : undefined
  } satisfies ErrorEvent);
};
