import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { listTripPhotos } from "@/src/photos/service";
import { apiErrorResponse } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** Whole-trip gallery for a member, ordered by capture time. */
export async function GET(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    return NextResponse.json(await listTripPhotos(user.id, (await context.params).tripId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
