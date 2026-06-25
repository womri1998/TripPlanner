import { NextResponse } from "next/server";
import { setLocalPassword } from "@/src/auth/service";
import { requireUser } from "@/src/auth/session";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const body = await request.json();
    await setLocalPassword(user.id, body.password);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
