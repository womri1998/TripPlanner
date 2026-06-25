import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { writePhotoBlob } from "@/src/photos/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export const dynamic = "force-dynamic";

/**
 * Step 2 (local provider): the direct byte sink. With a cloud provider the client
 * PUTs to a presigned URL instead and this route is unused.
 */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const bytes = new Uint8Array(await request.arrayBuffer());
    return NextResponse.json(await writePhotoBlob(user.id, (await context.params).id, bytes));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
