import { NextResponse } from "next/server";
import { createCalendarAuthorization } from "@/src/calendar/googleCalendarAuth";
import { requireUser } from "@/src/auth/session";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const user = await requireUser(request);
    const authorizationUrl = await createCalendarAuthorization(url.origin, user.id, url.searchParams.get("returnTo"));
    // Native clients (bearer auth) request the URL as JSON and open it themselves (expo-web-browser);
    // the callback stores the token server-side keyed to this user via the OAuth state.
    if (url.searchParams.get("mode") === "native") return NextResponse.json({ authorizationUrl });
    return NextResponse.redirect(authorizationUrl);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
