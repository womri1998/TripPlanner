import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { exploreRequestSchema } from "@tripplanner/core/explore";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { guardExpensiveRequest } from "@/src/server/guard";
import { assembleExplore } from "@/src/server/explore";
import { getTravelDataProvider } from "@/src/tools/providers/factory";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("trips.explore_nearby", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    await requireUser(request);
    guardExpensiveRequest(request, "trips.explore_nearby", { limit: 40 });
    const body = exploreRequestSchema.parse(await request.json());
    const result = await assembleExplore(getTravelDataProvider(), body);
    return NextResponse.json(result);
  } catch (error) {
    return apiErrorResponse(error);
  }
});
