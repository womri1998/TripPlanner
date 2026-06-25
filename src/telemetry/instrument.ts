import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "../auth/session";
import { apiErrorResponse } from "../server/api";
import { newRollup, runWithContext, RequestContext } from "./context";
import { recordApiEvent } from "./recorders";

/** Best-effort country from common CDN/proxy headers; "local" in development. */
const detectCountry = (request: Request): string | undefined => {
  const headers = request.headers;
  const fromHeader =
    headers.get("x-vercel-ip-country") ??
    headers.get("cf-ipcountry") ??
    headers.get("x-country") ??
    headers.get("x-geo-country");
  if (fromHeader && fromHeader !== "XX") return fromHeader.toUpperCase();
  return process.env.NODE_ENV === "production" ? undefined : "local";
};

const clientIp = (request: Request): string | undefined => {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || undefined;
  return request.headers.get("x-real-ip") ?? undefined;
};

/** A privacy-light stable id for an anonymous visitor (ip + UA, hashed). */
const anonId = (ip?: string, userAgent?: string): string =>
  `anon:${createHash("sha256").update(`${ip ?? ""}|${userAgent ?? ""}`).digest("hex").slice(0, 16)}`;

type RouteHandler<C> = (request: Request, routeContext: C) => Promise<NextResponse> | NextResponse;

/**
 * Wrap a Next.js route handler so every invocation:
 *  - establishes a {@link RequestContext} (so LLM/external/error recorders can
 *    attribute their events to this request, user, and country),
 *  - resolves the signed-in user (best effort, never fatal),
 *  - times the request and records one `api` telemetry event with rollups,
 *  - converts any thrown error into the standard JSON error response.
 *
 * Usage:
 *   export const POST = withTelemetry("trips.plan", async (req) => { ... });
 */
export const withTelemetry = <C = unknown>(feature: string, handler: RouteHandler<C>): RouteHandler<C> => {
  return async (request: Request, routeContext: C): Promise<NextResponse> => {
    const url = new URL(request.url);
    const ip = clientIp(request);
    const userAgent = request.headers.get("user-agent") ?? undefined;
    const context: RequestContext = {
      requestId: randomUUID(),
      feature,
      route: url.pathname,
      method: request.method,
      country: detectCountry(request),
      ip,
      userAgent,
      startedAt: Date.now(),
      rollup: newRollup()
    };

    return runWithContext(context, async () => {
      try {
        const user = await getSessionUser(request);
        if (user) {
          context.userId = user.id;
          context.userEmail = user.email;
          context.sessionId = `u:${user.id}`;
        }
      } catch {
        // Identity resolution must never break the request being measured.
      }
      if (!context.sessionId) context.sessionId = anonId(ip, userAgent);

      let response: NextResponse;
      try {
        response = await handler(request, routeContext);
      } catch (error) {
        // apiErrorResponse logs the error (with this request's context attached).
        response = apiErrorResponse(error);
      }

      recordApiEvent({
        method: context.method ?? request.method,
        route: context.route ?? url.pathname,
        status: response.status,
        ok: response.status < 400,
        durationMs: Date.now() - context.startedAt,
        ip,
        userAgent,
        llmCalls: context.rollup.llmCalls,
        externalCalls: context.rollup.externalCalls,
        tokensTotal: context.rollup.tokensTotal,
        costUsd: context.rollup.costUsd,
        errorCode: response.status >= 400 ? response.headers.get("x-error-code") ?? undefined : undefined
      });

      return response;
    });
  };
};
