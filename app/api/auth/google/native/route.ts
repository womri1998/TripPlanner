import { NextResponse } from "next/server";
import { signInWithGoogleIdToken } from "@/src/auth/google";
import { createSession, toPublicUser } from "@/src/auth/session";
import { enforceRateLimit } from "@/src/auth/rateLimit";
import { apiErrorResponse } from "@/src/server/api";
import { clientIp } from "@/src/server/clientIp";
import { withTelemetry } from "@/src/telemetry/instrument";

/**
 * Native Google sign-in (ADR-0003 §D5): a mobile client obtains a Google ID token on-device
 * (expo-auth-session) and posts it here; we verify it and issue a bearer token. No same-origin
 * check (bearer flow, no ambient cookie → no CSRF), rate-limited per IP.
 */
export const POST = withTelemetry("auth.google.native", async (request: Request): Promise<NextResponse> => {
  try {
    enforceRateLimit(`google-native:ip:${clientIp(request)}`, 20);
    const body = await request.json();
    const user = await signInWithGoogleIdToken(String(body.idToken ?? ""));
    const token = await createSession(user.id);
    return NextResponse.json({ user: toPublicUser(user), token });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
