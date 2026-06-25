import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/src/server/api";
import { requireAdmin } from "@/src/telemetry/admin";
import { summarize } from "@/src/telemetry/aggregate";
import { withTelemetry } from "@/src/telemetry/instrument";
import { resolveRange } from "@/src/telemetry/range";
import { readEvents } from "@/src/telemetry/store";

export const GET = withTelemetry("admin.metrics", async (request: Request): Promise<NextResponse> => {
  try {
    await requireAdmin(request);
    const range = resolveRange(request);
    const events = await readEvents({ sinceMs: range.sinceMs, untilMs: range.untilMs });
    const summary = summarize(events, { sinceMs: range.sinceMs, untilMs: range.untilMs });
    return NextResponse.json({ rangeLabel: range.label, generatedAt: new Date().toISOString(), ...summary });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
