import { NextResponse } from "next/server";
import { createCalendarAuthorization } from "@/src/calendar/googleCalendarAuth";
import { requireUser } from "@/src/auth/session";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const user = await requireUser(request);
    const authorizationUrl = await createCalendarAuthorization(url.origin, user.id, url.searchParams.get("returnTo"));
    return NextResponse.redirect(authorizationUrl);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
