import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { completePhoto } from "@/src/photos/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** Step 3: hash + dedup + commit the uploaded bytes, then auto-label and mark ready. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await completePhoto(user.id, (await context.params).id, await request.json()));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
