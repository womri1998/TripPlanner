import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/auth/session";
import { disconnectCalendar, getCalendarStatus } from "@/src/calendar/syncService";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ connected: false });
    return NextResponse.json(await getCalendarStatus(user.id));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await getSessionUser(request);
    if (user) await disconnectCalendar(user.id);
    return NextResponse.json({ connected: false });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
