import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { clearSharedAlbum, openSharedAlbum } from "@/src/collaboration/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

/** Open the shared Google Photos album (any member, once per group; notifies everyone). */
export async function POST(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await openSharedAlbum(user.id, (await context.params).tripId, await request.json()));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/** Unlink the album (owner/editor), re-enabling a fresh open. */
export async function DELETE(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await clearSharedAlbum(user.id, (await context.params).tripId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
