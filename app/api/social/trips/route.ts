import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/auth/session";
import { listDiscoverTrips } from "@/src/social/service";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const viewer = await getSessionUser(request);
    const limitParam = Number(new URL(request.url).searchParams.get("limit"));
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 24) : 6;
    return NextResponse.json({ trips: await listDiscoverTrips(viewer?.id, limit) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
