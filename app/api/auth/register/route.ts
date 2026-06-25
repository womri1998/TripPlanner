import { NextResponse } from "next/server";
import { registerLocalUser } from "@/src/auth/service";
import { createSession, setSessionCookie, toPublicUser } from "@/src/auth/session";
import { enforceRateLimit } from "@/src/auth/rateLimit";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { clientIp } from "@/src/server/clientIp";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("auth.register", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    // Trusted client IP (not the spoofable raw X-Forwarded-For) so account
    // creation can't be flooded by rotating the header.
    enforceRateLimit(`register:ip:${clientIp(request)}`, 5);
    const body = await request.json();
    const user = await registerLocalUser(body);
    const token = await createSession(user.id);
    const response = NextResponse.json({ user: toPublicUser(user) });
    setSessionCookie(response, token);
    return response;
  } catch (error) {
    return apiErrorResponse(error);
  }
});
