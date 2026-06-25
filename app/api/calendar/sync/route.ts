import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { tripPlanSchema } from "@tripplanner/core/schemas";
import { syncPlanForTrip, syncPlanForUser } from "@/src/calendar/syncService";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("calendar.sync", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const body = (await request.json()) as { plan?: unknown; tripId?: string; scope?: "user" | "trip" };
    const plan = tripPlanSchema.parse(body.plan);
    const tripId = body.tripId ?? plan.id;

    if (body.scope === "trip") {
      const results = await syncPlanForTrip(tripId, plan);
      return NextResponse.json({ scope: "trip", results });
    }

    const summary = await syncPlanForUser(user.id, tripId, plan);
    return NextResponse.json({ scope: "user", summary });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
