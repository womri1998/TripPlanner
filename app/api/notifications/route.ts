import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { listNotifications } from "@/src/collaboration/notifications";
import { apiErrorResponse } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** The signed-in user's notifications, most recent first. */
export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    return NextResponse.json(await listNotifications(user.id));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
