import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { closePoll } from "@/src/collaboration/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function POST(request: Request, context: { params: Promise<{ tripId: string; pollId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const params = await context.params;
    return NextResponse.json(await closePoll(user.id, params.tripId, params.pollId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
