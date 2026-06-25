import { NextResponse } from "next/server";
import { createGoogleAuthorization } from "@/src/auth/google";
import { getSessionUser } from "@/src/auth/session";
import { apiErrorResponse } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

export const GET = withTelemetry("auth.google.start", async (request: Request): Promise<NextResponse> => {
  try {
    const url = new URL(request.url);
    const mode = url.searchParams.get("mode") === "link" ? "link" : "login";
    const user = await getSessionUser(request);
    if (mode === "link" && !user) throw Object.assign(new Error("Sign in before linking a Google account."), { status: 401, code: "UNAUTHENTICATED" });
    const authorizationUrl = await createGoogleAuthorization(url.origin, mode, user?.id, url.searchParams.get("returnTo"));
    return NextResponse.redirect(authorizationUrl);
  } catch (error) {
    return apiErrorResponse(error);
  }
});
