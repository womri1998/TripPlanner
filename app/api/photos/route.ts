import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { createPhotoUpload } from "@/src/photos/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** Step 1 of the upload contract: reserve a photo + return where to PUT bytes. */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await createPhotoUpload(user.id, await request.json()));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
