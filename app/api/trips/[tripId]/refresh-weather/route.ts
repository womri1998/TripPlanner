import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { refreshTripWeather } from "@/src/collaboration/weatherRefresh";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { guardExpensiveRequest } from "@/src/server/guard";

/**
 * Re-fetch forecasts for any of the trip's days that have entered the forecast
 * window, persist the re-evaluated plan, and notify members of newly at-risk
 * days. Triggered by the client when a trip is opened.
 */
export async function POST(request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    guardExpensiveRequest(request, "trips.refresh_weather", { limit: 60 });
    const { tripId } = await context.params;
    return NextResponse.json(await refreshTripWeather(user.id, tripId));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
