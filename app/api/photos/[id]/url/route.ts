import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { getPhotoReadUrl } from "@/src/photos/service";
import { apiErrorResponse } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** Returns a URL the browser loads the bytes from (local route now, presigned later). */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    return NextResponse.json(await getPhotoReadUrl(user.id, (await context.params).id));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
