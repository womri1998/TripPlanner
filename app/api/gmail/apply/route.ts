import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { applyProposals, BookingProposal } from "@/src/gmail/matcher";
import { tripPlanSchema } from "@tripplanner/core/schemas";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

/**
 * Apply a set of reviewed Gmail booking proposals to a plan and return the updated plan.
 * Pure transformation (no Gmail call) — the client picks which proposals from a prior scan to
 * apply, then persists the returned plan via the normal trip-update path. The result is
 * re-validated so a malformed proposal can't corrupt the itinerary.
 */
export const POST = withTelemetry("gmail.apply", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    await requireUser(request);
    const body = (await request.json()) as { plan?: unknown; proposals?: unknown };
    const plan = tripPlanSchema.parse(body.plan);
    const proposals = (Array.isArray(body.proposals) ? body.proposals : []) as BookingProposal[];
    return NextResponse.json({ plan: tripPlanSchema.parse(applyProposals(plan, proposals)) });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
