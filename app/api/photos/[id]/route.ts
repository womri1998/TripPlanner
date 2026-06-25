import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { deletePhoto } from "@/src/photos/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** Delete a photo; its blob is reference-counted and GC'd when no longer used. */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await deletePhoto(user.id, (await context.params).id));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
