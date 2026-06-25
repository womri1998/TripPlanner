import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { createCollaborativeTrip, listTripsForUser } from "@/src/collaboration/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    return NextResponse.json(await listTripsForUser(user.id));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await createCollaborativeTrip(user.id, await request.json()), { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
