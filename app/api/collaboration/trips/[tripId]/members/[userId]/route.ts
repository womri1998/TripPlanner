import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { changeMemberRole } from "@/src/collaboration/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function PATCH(request: Request, context: { params: Promise<{ tripId: string; userId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const params = await context.params;
    const body = await request.json();
    return NextResponse.json(await changeMemberRole(user.id, params.tripId, params.userId, body.role));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
