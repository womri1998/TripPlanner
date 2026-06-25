import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { followUser, unfollowUser } from "@/src/social/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

const targetId = async (request: Request): Promise<string> => {
  const body = (await request.json().catch(() => ({}))) as { userId?: string };
  const userId = body.userId?.trim();
  if (!userId) throw Object.assign(new Error("A userId is required."), { status: 400 });
  return userId;
};

export const POST = withTelemetry("social.follow", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await followUser(user.id, await targetId(request)));
  } catch (error) {
    return apiErrorResponse(error);
  }
});

export const DELETE = withTelemetry("social.unfollow", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await unfollowUser(user.id, await targetId(request)));
  } catch (error) {
    return apiErrorResponse(error);
  }
});
