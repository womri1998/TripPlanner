import { NextResponse } from "next/server";
import { tripOrchestrator } from "@/src/orchestrator/tripOrchestrator";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { guardExpensiveRequest } from "@/src/server/guard";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("trips.plan", async (req: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(req);
    guardExpensiveRequest(req, "trips.plan", { limit: 12 });
    const body = await req.json();
    return NextResponse.json(await tripOrchestrator.generate(body));
  } catch (error) {
    return apiErrorResponse(error);
  }
});
