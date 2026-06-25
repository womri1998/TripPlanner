import { NextResponse } from "next/server";
import { authenticateLocalUser } from "@/src/auth/service";
import { createSession, setSessionCookie, toPublicUser } from "@/src/auth/session";
import { enforceRateLimit } from "@/src/auth/rateLimit";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { clientIp } from "@/src/server/clientIp";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("auth.login", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    const body = await request.json();
    const email = String(body.email ?? "").toLowerCase();
    // Per-account floor first: keyed on the targeted email alone so it CANNOT be
    // bypassed by rotating the source IP (the previous key folded in a spoofable
    // X-Forwarded-For, making per-account brute force unlimited). The per-source
    // limit is secondary and uses a trustworthy client IP.
    enforceRateLimit(`login:email:${email}`, 8);
    enforceRateLimit(`login:ip:${clientIp(request)}`, 20);
    const user = await authenticateLocalUser(body.email, body.password);
    const token = await createSession(user.id);
    const response = NextResponse.json({ user: toPublicUser(user) });
    setSessionCookie(response, token);
    return response;
  } catch (error) {
    return apiErrorResponse(error);
  }
});
