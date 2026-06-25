import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { enforceRateLimit } from "@/src/auth/rateLimit";
import { joinCollaborativeTrip } from "@/src/collaboration/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    // Cap attempts per account so a member can't brute-force others' invite codes.
    enforceRateLimit(`invite-join:${user.id}`, 10, 10 * 60_000);
    const body = await request.json();
    return NextResponse.json(await joinCollaborativeTrip(user.id, body.inviteCode));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
