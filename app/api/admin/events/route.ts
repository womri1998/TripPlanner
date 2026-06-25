import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/src/server/api";
import { requireAdmin } from "@/src/telemetry/admin";
import { withTelemetry } from "@/src/telemetry/instrument";
import { resolveRange } from "@/src/telemetry/range";
import { readEvents } from "@/src/telemetry/store";
import { TelemetryKind } from "@/src/telemetry/types";

const VALID_KINDS: TelemetryKind[] = ["api", "llm", "external", "error"];

/** Raw event feed, for drilling into a specific user or kind during debugging. */
export const GET = withTelemetry("admin.events", async (request: Request): Promise<NextResponse> => {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const range = resolveRange(request);
    const limit = Math.min(1000, Math.max(1, Number(params.get("limit") ?? 200)));
    const kinds = params
      .get("kind")
      ?.split(",")
      .map((value) => value.trim())
      .filter((value): value is TelemetryKind => VALID_KINDS.includes(value as TelemetryKind));
    const events = await readEvents({
      sinceMs: range.sinceMs,
      untilMs: range.untilMs,
      kinds: kinds?.length ? kinds : undefined,
      userId: params.get("userId") ?? undefined,
      limit
    });
    return NextResponse.json({ rangeLabel: range.label, count: events.length, events: events.reverse() });
  } catch (error) {
    return apiErrorResponse(error);
  }
});
