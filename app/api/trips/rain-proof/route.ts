import { NextResponse } from "next/server";
import { tripOrchestrator } from "@/src/orchestrator/tripOrchestrator";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { guardExpensiveRequest } from "@/src/server/guard";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("trips.rain_proof", async (req: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(req);
    guardExpensiveRequest(req, "trips.rain_proof", { limit: 30 });
    const body = await req.json();
    const dayNumber = Number(body.dayNumber ?? 1);
    return NextResponse.json(await tripOrchestrator.rainProofDay(body.plan, dayNumber));
  } catch (error) {
    return apiErrorResponse(error);
  }
});
