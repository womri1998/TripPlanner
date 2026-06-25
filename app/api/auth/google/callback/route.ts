import { NextResponse } from "next/server";
import { consumeGoogleCallback } from "@/src/auth/google";
import { createSession, setSessionCookie } from "@/src/auth/session";
import { apiErrorResponse } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

export const GET = withTelemetry("auth.google.callback", async (request: Request): Promise<NextResponse> => {
  try {
    const url = new URL(request.url);
    const state = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    if (!state || !code) {
      throw Object.assign(new Error(url.searchParams.get("error_description") ?? "Google sign-in was cancelled."), {
        status: 400,
        code: "INVALID_OAUTH_STATE",
        logMessage: `Google callback missing ${!state ? "state" : "code"}${url.searchParams.get("error") ? ` (Google error: ${url.searchParams.get("error")})` : ""}.`,
        logContext: { googleError: url.searchParams.get("error") ?? undefined }
      });
    }
    const result = await consumeGoogleCallback(state, code);
    const token = await createSession(result.user.id);
    const response = NextResponse.redirect(new URL(result.returnTo, url.origin));
    setSessionCookie(response, token);
    return response;
  } catch (error) {
    // apiErrorResponse logs the (enriched) error; we then redirect the user back
    // to the app with a friendly message instead of a raw JSON error page.
    const response = apiErrorResponse(error);
    if (response.status >= 400) {
      const url = new URL(request.url);
      return NextResponse.redirect(new URL(`/?authError=${encodeURIComponent(error instanceof Error ? error.message : "Google sign-in failed.")}`, url.origin));
    }
    return response;
  }
});
