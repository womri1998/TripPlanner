import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { createPoll, getCollaborativeTrip } from "@/src/collaboration/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function GET(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    const trip = await getCollaborativeTrip(user.id, (await context.params).tripId);
    return NextResponse.json(trip.polls);
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await createPoll(user.id, (await context.params).tripId, await request.json()), { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
