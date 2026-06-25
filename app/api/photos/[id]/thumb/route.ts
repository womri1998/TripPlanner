import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { streamPhoto, writePhotoThumb } from "@/src/photos/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";

export const dynamic = "force-dynamic";

/** Step 2b: stage the client-generated thumbnail (local provider). */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const bytes = new Uint8Array(await request.arrayBuffer());
    return NextResponse.json(await writePhotoThumb(user.id, (await context.params).id, bytes));
  } catch (error) {
    return apiErrorResponse(error);
  }
}

/** Serve the thumbnail (falls back to the original when none was stored). */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  try {
    const user = await requireUser(request);
    const { bytes, mime } = await streamPhoto(user.id, (await context.params).id, "thumb");
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": mime,
        // Thumbnails are immutable per photo id, so a short private cache is safe and cuts gallery reloads.
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
