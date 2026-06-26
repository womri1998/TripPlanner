import { NextResponse } from "next/server";
import { authenticateLocalUser, registerLocalUser } from "@/src/auth/service";
import { createSession, toPublicUser } from "@/src/auth/session";
import { enforceRateLimit } from "@/src/auth/rateLimit";
import { apiErrorResponse } from "@/src/server/api";
import { clientIp } from "@/src/server/clientIp";
import { withTelemetry } from "@/src/telemetry/instrument";

/**
 * Issues a bearer token from local credentials for native/in-car clients (ADR-0003 §D5).
 *
 * - `{ email, password }`        → sign in an existing account.
 * - `{ email, password, name }`  → register a new account, then sign in.
 *
 * Unlike `/api/auth/login`, this returns the opaque session token in the body so a
 * non-browser client can store it (e.g. iOS Keychain via the AuthTokenPort) and present it
 * as `Authorization: Bearer <token>`. It does NOT require same-origin: a bearer flow has no
 * ambient cookie and therefore no CSRF surface. The token IS a normal session token —
 * revoke it by calling `/api/auth/logout` with the same bearer header.
 *
 * The two paths share the same per-account/per-IP rate-limit budgets as `/api/auth/login`
 * and `/api/auth/register`, so the token route cannot be used to bypass those limits.
 */
export const POST = withTelemetry("auth.token", async (request: Request): Promise<NextResponse> => {
  try {
    const body = await request.json();
    const email = String(body.email ?? "").toLowerCase();
    const name = typeof body.name === "string" ? body.name.trim() : "";

    const user = name
      ? await (async () => {
          enforceRateLimit(`register:ip:${clientIp(request)}`, 5);
          return registerLocalUser({ email: body.email, password: body.password, name });
        })()
      : await (async () => {
          enforceRateLimit(`login:email:${email}`, 8);
          enforceRateLimit(`login:ip:${clientIp(request)}`, 20);
          return authenticateLocalUser(body.email, body.password);
        })();

    const token = await createSession(user.id);
    return NextResponse.json({ user: toPublicUser(user), token });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
