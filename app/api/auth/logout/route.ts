import { NextResponse } from "next/server";
import { clearSessionCookie, destroySession } from "@/src/auth/session";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    await destroySession(request);
    const response = NextResponse.json({ ok: true });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    return apiErrorResponse(error);
  }
}
