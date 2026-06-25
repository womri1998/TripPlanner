import { NextResponse } from "next/server";
import { consumeCalendarCallback } from "@/src/calendar/googleCalendarAuth";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  try {
    const state = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    if (!state || !code) {
      throw Object.assign(new Error(url.searchParams.get("error_description") ?? "Calendar authorization was cancelled."), { status: 400 });
    }
    const result = await consumeCalendarCallback(state, code);
    const target = new URL(result.returnTo, url.origin);
    target.searchParams.set("calendar", "connected");
    return NextResponse.redirect(target);
  } catch (error) {
    const response = apiErrorResponse(error);
    if (response.status >= 400) {
      return NextResponse.redirect(
        new URL(`/?calendarError=${encodeURIComponent(error instanceof Error ? error.message : "Calendar authorization failed.")}`, url.origin)
      );
    }
    return response;
  }
}
