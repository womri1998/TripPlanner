import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { departNow, getProgress, recordTrail, setVisited } from "@/src/collaboration/progress";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function GET(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    return NextResponse.json(await getProgress(user.id, (await context.params).tripId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const body = await request.json();
    return NextResponse.json(await recordTrail(user.id, (await context.params).tripId, body.points));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const body = await request.json();
    return NextResponse.json(await setVisited(user.id, (await context.params).tripId, String(body.stopId), Boolean(body.visited)));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PUT(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const body = await request.json();
    const departedAt = typeof body.departedAt === "string" ? body.departedAt : undefined;
    return NextResponse.json(await departNow(user.id, (await context.params).tripId, String(body.stopId), departedAt));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
