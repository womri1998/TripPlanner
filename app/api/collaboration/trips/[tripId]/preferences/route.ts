import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { updateMemberPreferences } from "@/src/collaboration/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function PATCH(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await updateMemberPreferences(user.id, (await context.params).tripId, await request.json()));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
