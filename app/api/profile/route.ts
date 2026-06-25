import { NextResponse } from "next/server";
import { getProfile, updateProfile } from "@/src/auth/service";
import { requireUser } from "@/src/auth/session";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

export const GET = withTelemetry("profile.get", async (request: Request): Promise<NextResponse> => {
  try {
    const user = await requireUser(request);
    return NextResponse.json(await getProfile(user.id));
  } catch (error) {
    return apiErrorResponse(error);
  }
});

export const PATCH = withTelemetry("profile.update", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    return NextResponse.json(await updateProfile(user.id, await request.json()));
  } catch (error) {
    return apiErrorResponse(error);
  }
});
