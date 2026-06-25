import { NextResponse } from "next/server";
import { getProfile } from "@/src/auth/service";
import { getSessionUser, toPublicUser } from "@/src/auth/session";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await getSessionUser(request);
    if (!user) return NextResponse.json({ user: null, profile: null });
    return NextResponse.json({ user: toPublicUser(user), profile: await getProfile(user.id) });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
