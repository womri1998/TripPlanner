import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/auth/session";
import { getFeed } from "@/src/social/service";
import { apiErrorResponse } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

export const GET = withTelemetry("feed.list", async (request: Request): Promise<NextResponse> => {
  try {
    const viewer = await getSessionUser(request);
    return NextResponse.json(await getFeed(viewer?.id));
  } catch (error) {
    return apiErrorResponse(error);
  }
});
