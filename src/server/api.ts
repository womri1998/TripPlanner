import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ExternalServiceError } from "../tools/errors";
import { logError } from "../telemetry/recorders";

/** Tag the response with the error code and log an enriched record. */
const errored = (
  body: Record<string, unknown>,
  status: number,
  code: string,
  error: unknown,
  log: { message?: string; details?: string } = {}
): NextResponse => {
  logError({
    error,
    code,
    status,
    message: log.message,
    details: log.details,
    // Client errors (4xx) are expected/recoverable; 5xx are real faults.
    level: status >= 500 ? "error" : "warning"
  });
  const response = NextResponse.json(body, { status });
  response.headers.set("x-error-code", code);
  return response;
};

export const apiErrorResponse = (error: unknown): NextResponse => {
  const status = typeof error === "object" && error && "status" in error && typeof error.status === "number"
    ? error.status
    : undefined;
  const code = typeof error === "object" && error && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
  if (error instanceof ExternalServiceError) {
    // error.details carries the raw upstream (Google/LLM) text — keep it out of
    // the client response (logError still records it for the admin dashboard).
    return errored({ error: error.message, code: error.code }, error.status, error.code, error);
  }
  if (error instanceof ZodError) {
    return errored(
      { error: "The request or generated response failed validation.", code: "VALIDATION_ERROR", details: error.flatten() },
      400,
      "VALIDATION_ERROR",
      error,
      { message: "A request body or generated response failed schema validation.", details: JSON.stringify(error.flatten()) }
    );
  }
  // An error WITHOUT an explicit `code` is unexpected (a real fault, e.g. a
  // thrown TypeError or a driver error); its message can carry internal detail
  // (paths, query text, stack-ish strings), so never echo it to the client.
  // Errors thrown deliberately carry a `code` and a message written for users,
  // so those are kept. logError still records the full message + stack either way.
  const clientMessage = code
    ? (error instanceof Error ? error.message : "Unexpected server error.")
    : "Something went wrong on our end. Please try again.";
  return errored(
    { error: clientMessage, code: code ?? "INTERNAL_ERROR" },
    status ?? 500,
    code ?? "INTERNAL_ERROR",
    error
  );
};

const originOf = (value: string): string | null => {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
};

/**
 * CSRF defense for state-changing requests (POST/PATCH/DELETE). Together with the
 * `SameSite=Lax` session cookie this enforces that every mutation comes from our
 * own origin:
 *
 *  - if `Origin` is present it must match this request's origin;
 *  - otherwise fall back to `Referer` (some same-origin requests omit `Origin`);
 *  - if NEITHER is present, reject. A cookie-bearing browser always sends at
 *    least one on a state-changing request, so a missing pair means we can't
 *    confirm the request is same-origin. The previous check silently ALLOWED
 *    this case — the CSRF gap being closed here.
 *
 * Consequence: non-browser API clients must send an `Origin` header. That's the
 * right strictness, since CSRF only concerns ambient-cookie browser requests.
 */
export const requireSameOrigin = (request: Request): void => {
  // A bearer token is not an ambient credential — a malicious page can neither read nor
  // attach it — so bearer-authenticated requests carry no CSRF risk and are exempt. Native
  // and in-car clients are cross-origin by construction and rely on this (ADR-0003 §D5).
  if (/^Bearer\s+/i.test(request.headers.get("authorization") ?? "")) return;

  const expected = new URL(request.url).origin;
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const actual = origin ?? (referer ? originOf(referer) : null);

  if (actual !== expected) {
    throw Object.assign(new Error("Cross-origin request rejected."), {
      status: 403,
      code: "INVALID_ORIGIN",
      logMessage: `Same-origin check failed (saw ${actual ?? "no Origin/Referer"}, expected ${expected}).`,
      logContext: { origin, referer, expected }
    });
  }
};
