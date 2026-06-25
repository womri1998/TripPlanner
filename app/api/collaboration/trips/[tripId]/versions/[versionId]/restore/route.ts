import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { restoreTripVersion } from "@/src/collaboration/versioning";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function POST(request: Request, context: { params: Promise<{ tripId: string; versionId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const { tripId, versionId } = await context.params;
    return NextResponse.json(await restoreTripVersion(user.id, tripId, versionId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
