import { NextResponse } from "next/server";
import { tripOrchestrator } from "@/src/orchestrator/tripOrchestrator";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { guardExpensiveRequest } from "@/src/server/guard";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("planner.consult", async (req: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(req);
    guardExpensiveRequest(req, "planner.consult", { limit: 40, maxBodyBytes: 256 * 1024 });
    const body = await req.json();
    return NextResponse.json(await tripOrchestrator.consult(body.messages, body.request));
  } catch (error) {
    return apiErrorResponse(error);
  }
});
