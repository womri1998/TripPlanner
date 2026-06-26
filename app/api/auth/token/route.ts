import { NextResponse } from "next/server";
import { authenticateLocalUser } from "@/src/auth/service";
import { createSession, toPublicUser } from "@/src/auth/session";
import { enforceRateLimit } from "@/src/auth/rateLimit";
import { apiErrorResponse } from "@/src/server/api";
import { clientIp } from "@/src/server/clientIp";
import { withTelemetry } from "@/src/telemetry/instrument";

/**
 * Issues a bearer token from local credentials for native/in-car clients (ADR-0003 §D5).
 *
 * Unlike `/api/auth/login`, this returns the opaque session token in the body so a
 * non-browser client can store it (e.g. iOS Keychain via the AuthTokenPort) and present it
 * as `Authorization: Bearer <token>`. It does NOT require same-origin: a bearer flow has no
 * ambient cookie and therefore no CSRF surface. The token IS a normal session token —
 * revoke it by calling `/api/auth/logout` with the same bearer header.
 *
 * It shares the per-account and per-IP rate-limit budgets with `/api/auth/login`, so the
 * token path cannot be used to bypass login brute-force throttling.
 */
export const POST = withTelemetry("auth.token", async (request: Request): Promise<NextResponse> => {
  try {
    const body = await request.json();
    const email = String(body.email ?? "").toLowerCase();
    enforceRateLimit(`login:email:${email}`, 8);
    enforceRateLimit(`login:ip:${clientIp(request)}`, 20);
    const user = await authenticateLocalUser(body.email, body.password);
    const token = await createSession(user.id);
    return NextResponse.json({ user: toPublicUser(user), token });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
