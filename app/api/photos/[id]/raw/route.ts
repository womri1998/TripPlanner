import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { streamPhoto } from "@/src/photos/service";
import { apiErrorResponse } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** Streams the stored bytes for the local provider; private and never cached. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    const { bytes, mime } = await streamPhoto(user.id, (await context.params).id);
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
