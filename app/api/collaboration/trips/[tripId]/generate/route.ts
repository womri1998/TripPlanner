import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { getGroupPlanningRequest, updateCollaborativeTrip } from "@/src/collaboration/service";
import { tripOrchestrator } from "@/src/orchestrator/tripOrchestrator";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry(
  "collaboration.generate",
  async (request: Request, context: { params: Promise<{ tripId: string }> }): Promise<NextResponse> => {
    try {
      requireSameOrigin(request);
      const user = await requireUser(request);
      const tripId = (await context.params).tripId;
      const groupRequest = await getGroupPlanningRequest(user.id, tripId);
      const plan = await tripOrchestrator.generate(groupRequest);
      return NextResponse.json(await updateCollaborativeTrip(user.id, tripId, { plan }));
    } catch (error) {
      return apiErrorResponse(error);
    }
  }
);
