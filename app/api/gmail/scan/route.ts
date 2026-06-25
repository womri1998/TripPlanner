import { NextResponse } from "next/server";
import { requireUser } from "@/src/auth/session";
import { scanInbox } from "@/src/gmail/service";
import { apiErrorResponse, requireSameOrigin } from "@/src/server/api";
import { withTelemetry } from "@/src/telemetry/instrument";

export const POST = withTelemetry("gmail.scan", async (request: Request): Promise<NextResponse> => {
  try {
    requireSameOrigin(request);
    const user = await requireUser(request);
    const body = (await request.json()) as { plan?: unknown };
    return NextResponse.json(await scanInbox(user.id, body.plan));
  } catch (error) {
    return apiErrorResponse(error);
  }
});
