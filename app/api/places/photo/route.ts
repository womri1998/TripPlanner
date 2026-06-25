import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/src/server/api";
import { guardExpensiveRequest } from "@/src/server/guard";
import { ExternalServiceError } from "@/src/tools/errors";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<NextResponse> {
  try {
    // Unauthenticated, billable Google proxy: cap per-IP so it can't be abused
    // as a free image proxy / quota drain. Generous — a single itinerary view
    // legitimately loads many photos.
    guardExpensiveRequest(req, "places.photo", { limit: 300 });
    const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
    if (!apiKey) throw new ExternalServiceError("MISSING_API_KEY", "GOOGLE_MAPS_SERVER_API_KEY is not configured.", 503);

    const url = new URL(req.url);
    const name = url.searchParams.get("name") ?? "";
    const maxWidth = Math.min(1600, Math.max(100, Number(url.searchParams.get("maxWidth") ?? 800)));
    if (!/^places\/[^/]+\/photos\/[^/]+$/.test(name)) {
      throw new ExternalServiceError("PHOTO_UNAVAILABLE", "Invalid Google photo resource name.", 400);
    }

    const response = await fetch(
      `https://places.googleapis.com/v1/${name}/media?maxWidthPx=${maxWidth}&key=${encodeURIComponent(apiKey)}`,
      { redirect: "follow", cache: "no-store" }
    );
    if (!response.ok) {
      throw new ExternalServiceError("PHOTO_UNAVAILABLE", "Google Place photo could not be loaded.", response.status);
    }
    const bytes = await response.arrayBuffer();
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": response.headers.get("Content-Type") ?? "image/jpeg",
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
