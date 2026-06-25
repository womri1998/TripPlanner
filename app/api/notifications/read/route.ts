import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { markNotificationsRead } from "@/src/collaboration/notifications";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** Mark notifications read. Body `{ ids?: string[] }` — omit `ids` to mark all read. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const body = (await request.json().catch(() => ({}))) as { ids?: unknown };
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : undefined;
    return NextResponse.json(await markNotificationsRead(user.id, ids));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
