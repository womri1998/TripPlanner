import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/auth/session";
import { getPublicTrip } from "@/src/social/service";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    const viewer = await getSessionUser(request);
    return NextResponse.json(await getPublicTrip((await context.params).tripId, viewer?.id));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
