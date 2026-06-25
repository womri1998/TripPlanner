import { NextResponse } from "next/server";
import { getSessionUser } from "@/src/auth/session";
import { getPublicProfile } from "@/src/social/service";
import { apiErrorResponse } from "@/src/server/api";

export async function GET(request: Request, context: { params: Promise<{ userId: string }> }): Promise<NextResponse> {
  try {
    const viewer = await getSessionUser(request);
    return NextResponse.json(await getPublicProfile((await context.params).userId, viewer?.id));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
