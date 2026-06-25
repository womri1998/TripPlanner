import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { commentOnProposal } from "@/src/collaboration/versioning";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function POST(request: Request, context: { params: Promise<{ tripId: string; proposalId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const { tripId, proposalId } = await context.params;
    return NextResponse.json(await commentOnProposal(user.id, tripId, proposalId, await request.json()));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
