import {
  ApiEvent,
  ErrorEvent,
  ExternalCallEvent,
  LlmUsageEvent,
  TelemetryEvent
} from "./types";

/** Shape returned to the admin dashboard / metrics API. */
export interface MetricsSummary {
  range: { sinceMs: number; untilMs: number };
  totals: {
    requests: number;
    errors: number;
    warnings: number;
    errorRate: number;
    llmCalls: number;
    externalCalls: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number;
    uniqueUsers: number;
    uniqueSessions: number;
    uniqueCountries: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
  };
  byDay: Array<{
    date: string;
    requests: number;
    errors: number;
    llmCalls: number;
    totalTokens: number;
    costUsd: number;
  }>;
  byUser: Array<{
    userId: string;
    email?: string;
    requests: number;
    llmCalls: number;
    totalTokens: number;
    costUsd: number;
    errors: number;
    countries: string[];
    features: string[];
    lastSeen: string;
  }>;
  byFeature: Array<{
    feature: string;
    requests: number;
    errors: number;
    llmCalls: number;
    totalTokens: number;
    costUsd: number;
    avgLatencyMs: number;
  }>;
  byCountry: Array<{ country: string; requests: number; users: number }>;
  byModel: Array<{ model: string; provider: string; calls: number; totalTokens: number; costUsd: number }>;
  byExternal: Array<{ system: string; calls: number; failures: number; costUsd: number }>;
  statusCodes: Array<{ status: number; count: number }>;
  recentErrors: ErrorEvent[];
}

const ANONYMOUS = "anonymous";

const percentile = (sorted: number[], p: number): number => {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Math.round(sorted[index]);
};

const round2 = (value: number): number => Math.round(value * 100) / 100;
const round6 = (value: number): number => Math.round(value * 1_000_000) / 1_000_000;

/** Increment a counter inside a Map keyed by `key`, creating the row on demand. */
const upsert = <T>(map: Map<string, T>, key: string, create: () => T): T => {
  let row = map.get(key);
  if (!row) {
    row = create();
    map.set(key, row);
  }
  return row;
};

/**
 * Fold a flat event stream into the dashboard summary. Pure and synchronous so
 * it is trivially testable; the API route only handles reading + auth.
 */
export const summarize = (
  events: TelemetryEvent[],
  range: { sinceMs: number; untilMs: number },
  options: { recentErrorLimit?: number; topLimit?: number } = {}
): MetricsSummary => {
  const recentErrorLimit = options.recentErrorLimit ?? 50;
  const topLimit = options.topLimit ?? 50;

  const api = events.filter((event): event is ApiEvent => event.kind === "api");
  const llm = events.filter((event): event is LlmUsageEvent => event.kind === "llm");
  const external = events.filter((event): event is ExternalCallEvent => event.kind === "external");
  const errors = events.filter((event): event is ErrorEvent => event.kind === "error");

  const promptTokens = llm.reduce((sum, event) => sum + event.promptTokens, 0);
  const completionTokens = llm.reduce((sum, event) => sum + event.completionTokens, 0);
  const totalTokens = llm.reduce((sum, event) => sum + event.totalTokens, 0);
  const llmCost = llm.reduce((sum, event) => sum + event.costUsd, 0);
  const externalCost = external.reduce((sum, event) => sum + (event.costUsd ?? 0), 0);

  const latencies = api.map((event) => event.durationMs).sort((a, b) => a - b);
  const avgLatencyMs = api.length ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / api.length) : 0;

  const sessions = new Set<string>();
  const users = new Set<string>();
  const countries = new Set<string>();

  // --- per-day -------------------------------------------------------------
  type DayRow = MetricsSummary["byDay"][number];
  const byDay = new Map<string, DayRow>();
  const touchDay = (iso: string): DayRow =>
    upsert(byDay, iso.slice(0, 10), () => ({ date: iso.slice(0, 10), requests: 0, errors: 0, llmCalls: 0, totalTokens: 0, costUsd: 0 }));

  // --- per-user ------------------------------------------------------------
  type UserAccum = MetricsSummary["byUser"][number] & { countrySet: Set<string>; featureSet: Set<string> };
  const byUser = new Map<string, UserAccum>();
  const touchUser = (userId: string | undefined, email?: string): UserAccum => {
    const key = userId ?? ANONYMOUS;
    const row = upsert(byUser, key, () => ({
      userId: key,
      email,
      requests: 0,
      llmCalls: 0,
      totalTokens: 0,
      costUsd: 0,
      errors: 0,
      countries: [],
      features: [],
      lastSeen: "",
      countrySet: new Set<string>(),
      featureSet: new Set<string>()
    }));
    if (email && !row.email) row.email = email;
    return row;
  };

  // --- per-feature ---------------------------------------------------------
  type FeatureAccum = MetricsSummary["byFeature"][number] & { latencyTotal: number };
  const byFeature = new Map<string, FeatureAccum>();
  const touchFeature = (feature: string): FeatureAccum =>
    upsert(byFeature, feature, () => ({
      feature,
      requests: 0,
      errors: 0,
      llmCalls: 0,
      totalTokens: 0,
      costUsd: 0,
      avgLatencyMs: 0,
      latencyTotal: 0
    }));

  const byCountry = new Map<string, { country: string; requests: number; userSet: Set<string> }>();
  const byModel = new Map<string, MetricsSummary["byModel"][number]>();
  const byExternal = new Map<string, MetricsSummary["byExternal"][number]>();
  const statusCodes = new Map<number, number>();

  const bumpLastSeen = (row: UserAccum, ts: string): void => {
    if (!row.lastSeen || ts > row.lastSeen) row.lastSeen = ts;
  };

  for (const event of api) {
    if (event.sessionId) sessions.add(event.sessionId);
    if (event.userId) users.add(event.userId);
    if (event.country) countries.add(event.country);

    const day = touchDay(event.ts);
    day.requests += 1;
    day.costUsd += event.costUsd;

    const user = touchUser(event.userId, event.userEmail);
    user.requests += 1;
    user.costUsd += event.costUsd;
    bumpLastSeen(user, event.ts);
    if (event.country) user.countrySet.add(event.country);
    if (event.feature) user.featureSet.add(event.feature);

    const feature = touchFeature(event.feature ?? "(unlabeled)");
    feature.requests += 1;
    feature.latencyTotal += event.durationMs;
    feature.costUsd += event.costUsd;

    if (event.country) {
      const country = upsert(byCountry, event.country, () => ({ country: event.country!, requests: 0, userSet: new Set<string>() }));
      country.requests += 1;
      if (event.userId) country.userSet.add(event.userId);
    }

    statusCodes.set(event.status, (statusCodes.get(event.status) ?? 0) + 1);
  }

  for (const event of llm) {
    const day = touchDay(event.ts);
    day.llmCalls += 1;
    day.totalTokens += event.totalTokens;

    const user = touchUser(event.userId, event.userEmail);
    user.llmCalls += 1;
    user.totalTokens += event.totalTokens;
    bumpLastSeen(user, event.ts);

    if (event.feature) {
      const feature = touchFeature(event.feature);
      feature.llmCalls += 1;
      feature.totalTokens += event.totalTokens;
    }

    const model = upsert(byModel, `${event.provider}:${event.model}`, () => ({
      model: event.model,
      provider: event.provider,
      calls: 0,
      totalTokens: 0,
      costUsd: 0
    }));
    model.calls += 1;
    model.totalTokens += event.totalTokens;
    model.costUsd += event.costUsd;
  }

  for (const event of external) {
    const system = upsert(byExternal, event.system, () => ({ system: event.system, calls: 0, failures: 0, costUsd: 0 }));
    system.calls += 1;
    if (!event.success) system.failures += 1;
    system.costUsd += event.costUsd ?? 0;
  }

  // Only level "error" counts toward error tallies/rate; warnings (e.g. expected
  // upstream hiccups) are surfaced separately and in the recent-errors list.
  for (const event of errors) {
    if (event.level !== "error") continue;
    touchDay(event.ts).errors += 1;
    if (event.userId) touchUser(event.userId, event.userEmail).errors += 1;
    if (event.feature) touchFeature(event.feature).errors += 1;
  }

  const finalizeUser = (row: UserAccum): MetricsSummary["byUser"][number] => ({
    userId: row.userId,
    email: row.email,
    requests: row.requests,
    llmCalls: row.llmCalls,
    totalTokens: row.totalTokens,
    costUsd: round6(row.costUsd),
    errors: row.errors,
    countries: [...row.countrySet].sort(),
    features: [...row.featureSet].sort(),
    lastSeen: row.lastSeen
  });

  const finalizeFeature = (row: FeatureAccum): MetricsSummary["byFeature"][number] => ({
    feature: row.feature,
    requests: row.requests,
    errors: row.errors,
    llmCalls: row.llmCalls,
    totalTokens: row.totalTokens,
    costUsd: round6(row.costUsd),
    avgLatencyMs: row.requests ? Math.round(row.latencyTotal / row.requests) : 0
  });

  return {
    range,
    totals: {
      requests: api.length,
      errors: errors.filter((event) => event.level === "error").length,
      warnings: errors.filter((event) => event.level === "warning").length,
      errorRate: api.length ? round2(errors.filter((event) => event.level === "error").length / api.length) : 0,
      llmCalls: llm.length,
      externalCalls: external.length,
      promptTokens,
      completionTokens,
      totalTokens,
      costUsd: round6(llmCost + externalCost),
      uniqueUsers: users.size,
      uniqueSessions: sessions.size,
      uniqueCountries: countries.size,
      avgLatencyMs,
      p95LatencyMs: percentile(latencies, 95)
    },
    byDay: [...byDay.values()]
      .map((row) => ({ ...row, costUsd: round6(row.costUsd) }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    byUser: [...byUser.values()].map(finalizeUser).sort((a, b) => b.requests - a.requests).slice(0, topLimit),
    byFeature: [...byFeature.values()].map(finalizeFeature).sort((a, b) => b.requests - a.requests).slice(0, topLimit),
    byCountry: [...byCountry.values()]
      .map((row) => ({ country: row.country, requests: row.requests, users: row.userSet.size }))
      .sort((a, b) => b.requests - a.requests),
    byModel: [...byModel.values()].map((row) => ({ ...row, costUsd: round6(row.costUsd) })).sort((a, b) => b.costUsd - a.costUsd),
    byExternal: [...byExternal.values()].map((row) => ({ ...row, costUsd: round6(row.costUsd) })).sort((a, b) => b.calls - a.calls),
    statusCodes: [...statusCodes.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => a.status - b.status),
    recentErrors: errors.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, recentErrorLimit)
  };
};
