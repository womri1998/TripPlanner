import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { listTripVersions } from "@/src/collaboration/versioning";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    return NextResponse.json(await listTripVersions(user.id, (await context.params).tripId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
