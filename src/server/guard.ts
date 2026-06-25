import { enforceRateLimit } from "../auth/rateLimit";
import { getContext } from "../telemetry/context";
import { clientIp } from "./clientIp";

/**
 * Reject oversized request bodies up front, based on the declared
 * `Content-Length`. Trip requests and chat payloads are small JSON; this caps a
 * cheap amplification vector (a multi-megabyte body that the whole-file JSON
 * store would otherwise have to ingest) before any parsing happens.
 */
export const enforceBodyLimit = (request: Request, maxBytes = 64 * 1024): void => {
  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxBytes) {
    throw Object.assign(new Error("Request body is too large."), {
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
      logContext: { contentLength: length, maxBytes }
    });
  }
};

/**
 * A trustworthy rate-limit identity for the active request: the signed-in user
 * when known (resolved by {@link withTelemetry} into the request context), else
 * the non-spoofable client IP. Tying the bucket to an account when possible
 * means abuse is attributable and a logged-in user gets their own quota.
 */
export const rateLimitIdentity = (request: Request): string => {
  const userId = getContext()?.userId;
  return userId ? `user:${userId}` : `ip:${clientIp(request)}`;
};

/**
 * Throttle an expensive (LLM / paid third-party) endpoint and cap its body.
 *
 * These endpoints intentionally run with no auth wall so the core "plan a trip"
 * flow stays usable anonymously from the landing page — which makes a
 * non-spoofable per-identity rate limit the primary control against
 * cost/denial-of-service abuse of the LLM and Google/Ticketmaster quotas.
 */
export const guardExpensiveRequest = (
  request: Request,
  scope: string,
  options: { limit?: number; windowMs?: number; maxBodyBytes?: number } = {}
): void => {
  enforceBodyLimit(request, options.maxBodyBytes);
  enforceRateLimit(`${scope}:${rateLimitIdentity(request)}`, options.limit ?? 15, options.windowMs ?? 10 * 60_000);
};
