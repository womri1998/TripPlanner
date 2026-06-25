/** Parse a time window from request query params for the admin endpoints. */

const RANGE_MS: Record<string, number> = {
  "1h": 3_600_000,
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
  "90d": 90 * 86_400_000
};

export interface ResolvedRange {
  sinceMs: number;
  untilMs: number;
  /** The label echoed back to the client (e.g. "7d" or "custom"). */
  label: string;
}

/**
 * Resolve `[sinceMs, untilMs]` from either `?range=24h|7d|30d|90d` (default 7d)
 * or explicit `?sinceMs=&untilMs=` epoch-millisecond bounds.
 */
export const resolveRange = (request: Request): ResolvedRange => {
  const params = new URL(request.url).searchParams;
  const sinceParam = params.get("sinceMs");
  const untilParam = params.get("untilMs");
  if (sinceParam) {
    const sinceMs = Number(sinceParam);
    const untilMs = untilParam ? Number(untilParam) : Date.now();
    if (Number.isFinite(sinceMs) && Number.isFinite(untilMs)) {
      return { sinceMs, untilMs, label: "custom" };
    }
  }
  const label = params.get("range") ?? "7d";
  const span = RANGE_MS[label] ?? RANGE_MS["7d"];
  const untilMs = Date.now();
  return { sinceMs: untilMs - span, untilMs, label: RANGE_MS[label] ? label : "7d" };
};
