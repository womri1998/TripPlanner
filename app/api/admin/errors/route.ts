import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/src/server/api";
import { requireAdmin } from "@/src/telemetry/admin";
import { withTelemetry } from "@/src/telemetry/instrument";
import { resolveRange } from "@/src/telemetry/range";
import { readEvents } from "@/src/telemetry/store";

export const GET = withTelemetry("admin.errors", async (request: Request): Promise<NextResponse> => {
  try {
    await requireAdmin(request);
    const range = resolveRange(request);
    const limit = Math.min(500, Math.max(1, Number(new URL(request.url).searchParams.get("limit") ?? 100)));
    const events = await readEvents({ sinceMs: range.sinceMs, untilMs: range.untilMs, kinds: ["error"], limit });
    return NextResponse.json({ rangeLabel: range.label, count: events.length, errors: events.reverse() });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
