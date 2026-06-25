import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { voteInPoll } from "@/src/collaboration/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function POST(request: Request, context: { params: Promise<{ tripId: string; pollId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const params = await context.params;
    const body = await request.json();
    return NextResponse.json(await voteInPoll(user.id, params.tripId, params.pollId, body.optionIds));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
