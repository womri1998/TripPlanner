import { NextResponse } from "next/server";
import { createGmailAuthorization } from "@/src/gmail/gmailAuth";
import { requireUser } from "@/src/auth/session";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const user = await requireUser(request);
    const authorizationUrl = await createGmailAuthorization(url.origin, user.id, url.searchParams.get("returnTo"));
    // Native clients (bearer auth) can't follow a 302 into a logged-in browser session, so they
    // request the URL as JSON and open it themselves (expo-web-browser). The callback still stores
    // the token server-side keyed to this user via the OAuth state.
    if (url.searchParams.get("mode") === "native") return NextResponse.json({ authorizationUrl });
    return NextResponse.redirect(authorizationUrl);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
