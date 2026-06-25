import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Keep all persistence in-memory so the suite makes no billable calls and
// touches no real data file.
beforeAll(() => {
  process.env.TRIPPLANNER_TELEMETRY_DIR = ":memory:";
  process.env.TRIPPLANNER_DATA_FILE = ":memory:";
});

import { newRollup, runWithContext, RequestContext } from "../src/telemetry/context";
import { estimateLlmCostUsd, priceForModel } from "../src/telemetry/pricing";
import { logError, recordExternalCall, recordLlmUsage } from "../src/telemetry/recorders";
import { readEvents, recordEvent, resetTelemetry } from "../src/telemetry/store";
import { summarize } from "../src/telemetry/aggregate";
import { describeError } from "../src/telemetry/errorCatalog";
import { requireAdmin } from "../src/telemetry/admin";
import { withTelemetry } from "../src/telemetry/instrument";
import { ErrorEvent, LlmUsageEvent, TelemetryEvent } from "../src/telemetry/types";
import { ExternalServiceError } from "../src/tools/errors";
import { authenticateLocalUser, registerLocalUser } from "../src/auth/service";
import { enforceRateLimit } from "../src/auth/rateLimit";
import { resetMemoryStore, updateStore } from "../src/collaboration/store";

const context = (overrides: Partial<RequestContext> = {}): RequestContext => ({
  requestId: "req-1",
  feature: "trips.plan",
  route: "/api/trips/plan",
  method: "POST",
  userId: "user-1",
  userEmail: "a@example.com",
  sessionId: "u:user-1",
  country: "US",
  startedAt: Date.now(),
  rollup: newRollup(),
  ...overrides
});

beforeEach(() => resetTelemetry());

describe("pricing", () => {
  it("computes cost from per-million token rates", () => {
    // gpt-4o-mini: $0.15/1M in, $0.60/1M out.
    expect(estimateLlmCostUsd("gpt-4o-mini", 1_000_000, 1_000_000)).toBeCloseTo(0.75, 6);
  });

  it("matches the longest model prefix", () => {
    expect(priceForModel("gpt-5.5-2026-01")).toEqual(priceForModel("gpt-5.5"));
  });

  it("falls back to the default rate for an unknown model", () => {
    expect(priceForModel("totally-made-up-model")).toEqual(priceForModel("default"));
  });

  it("honours LLM_PRICE_OVERRIDES", () => {
    process.env.LLM_PRICE_OVERRIDES = JSON.stringify({ "custom-x": { inputPer1M: 10, outputPer1M: 20 } });
    expect(estimateLlmCostUsd("custom-x", 1_000_000, 0)).toBeCloseTo(10, 6);
    delete process.env.LLM_PRICE_OVERRIDES;
  });

  it("treats the mock model as free", () => {
    expect(estimateLlmCostUsd("mock", 5000, 5000)).toBe(0);
  });
});

describe("store", () => {
  const make = (over: Partial<TelemetryEvent>): TelemetryEvent =>
    ({ id: crypto.randomUUID(), kind: "api", ts: new Date().toISOString(), ...over } as TelemetryEvent);

  it("records and reads back events", async () => {
    recordEvent(make({ kind: "error", level: "error", message: "boom" } as Partial<ErrorEvent>));
    const events = await readEvents();
    expect(events).toHaveLength(1);
    expect(events[0].kind).toBe("error");
  });

  it("filters by kind, user and time window", async () => {
    const old = new Date(Date.now() - 10 * 86_400_000).toISOString();
    recordEvent(make({ kind: "llm", ts: old, userId: "user-1" } as Partial<LlmUsageEvent>));
    recordEvent(make({ kind: "api", userId: "user-2" }));
    recordEvent(make({ kind: "api", userId: "user-1" }));

    expect(await readEvents({ kinds: ["api"] })).toHaveLength(2);
    expect(await readEvents({ userId: "user-1" })).toHaveLength(2);
    const recent = await readEvents({ sinceMs: Date.now() - 86_400_000 });
    expect(recent.every((event) => event.ts !== old)).toBe(true);
  });

  it("applies the limit to the most recent events", async () => {
    for (let i = 0; i < 5; i += 1) recordEvent(make({ kind: "api" }));
    expect(await readEvents({ limit: 2 })).toHaveLength(2);
  });
});

describe("recorders + request context", () => {
  it("attributes LLM usage to the active request and updates the rollup", async () => {
    const ctx = context();
    await runWithContext(ctx, async () => {
      recordLlmUsage({
        provider: "openai",
        model: "gpt-5.5",
        operation: "trip_plan_draft",
        promptTokens: 1000,
        completionTokens: 500,
        durationMs: 42,
        success: true
      });
    });

    expect(ctx.rollup.llmCalls).toBe(1);
    expect(ctx.rollup.tokensTotal).toBe(1500);
    expect(ctx.rollup.costUsd).toBeGreaterThan(0);

    const [event] = (await readEvents({ kinds: ["llm"] })) as LlmUsageEvent[];
    expect(event.userId).toBe("user-1");
    expect(event.feature).toBe("trips.plan");
    expect(event.requestId).toBe("req-1");
    expect(event.totalTokens).toBe(1500);
  });

  it("counts external calls in the rollup", async () => {
    const ctx = context();
    await runWithContext(ctx, async () => {
      recordExternalCall({ system: "google_places", operation: "searchText", durationMs: 5, success: true });
    });
    expect(ctx.rollup.externalCalls).toBe(1);
  });

  it("dedupes identical errors per request but keeps distinct ones", async () => {
    const ctx = context();
    await runWithContext(ctx, async () => {
      logError({ error: Object.assign(new Error("boom"), { code: "API_FAILURE" }) });
      logError({ error: Object.assign(new Error("boom"), { code: "API_FAILURE" }) }); // same signature → skipped
      logError({ error: Object.assign(new Error("other"), { code: "LLM_FAILURE" }) }); // distinct → kept
    });
    expect(await readEvents({ kinds: ["error"] })).toHaveLength(2);
  });
});

describe("error enrichment", () => {
  it("describeError returns a runbook entry for known codes and a status fallback otherwise", () => {
    const llm = describeError("LLM_FAILURE");
    expect(llm.title).toMatch(/AI provider/i);
    expect(llm.hint).toMatch(/details/i);

    const unknown = describeError("TOTALLY_UNKNOWN", 503);
    expect(unknown.title).toBe("Server error");
  });

  it("captures upstream details, explanation, hint and a titled message", async () => {
    await runWithContext(context(), async () => {
      logError({
        error: new ExternalServiceError("LLM_FAILURE", "OpenAI planning request failed.", 502, "rate limit exceeded"),
        code: "LLM_FAILURE",
        status: 502
      });
    });
    const [event] = (await readEvents({ kinds: ["error"] })) as ErrorEvent[];
    expect(event.code).toBe("LLM_FAILURE");
    expect(event.level).toBe("error");
    expect(event.details).toBe("rate limit exceeded");
    expect(event.explanation).toMatch(/LLM|OpenAI/i);
    expect(event.hint).toBeTruthy();
    expect(event.message.startsWith("AI provider failed:")).toBe(true);
  });

  it("prefers a log-only message and merges reason/logContext from the error", async () => {
    await runWithContext(context(), async () => {
      logError({
        error: Object.assign(new Error("Email or password is incorrect."), {
          code: "INVALID_CREDENTIALS",
          status: 401,
          reason: "WRONG_PASSWORD",
          logMessage: "Local sign-in failed for a@example.com (WRONG_PASSWORD).",
          logContext: { email: "a@example.com" }
        }),
        code: "INVALID_CREDENTIALS",
        status: 401
      });
    });
    const [event] = (await readEvents({ kinds: ["error"] })) as ErrorEvent[];
    expect(event.level).toBe("warning"); // 401 → warning
    expect(event.message).toContain("WRONG_PASSWORD");
    expect(event.context).toMatchObject({ email: "a@example.com", reason: "WRONG_PASSWORD" });
  });
});

describe("withTelemetry wrapper", () => {
  it("records one api event with per-request rollups and the same requestId", async () => {
    const { NextResponse } = await import("next/server");
    const handler = withTelemetry("trips.plan", async () => {
      recordLlmUsage({
        provider: "mock",
        model: "mock",
        operation: "trip_plan_draft",
        promptTokens: 100,
        completionTokens: 100,
        durationMs: 1,
        success: true,
        costUsd: 0
      });
      return NextResponse.json({ ok: true });
    });

    const response = await handler(new Request("http://localhost/api/trips/plan", { method: "POST" }), undefined);
    expect(response.status).toBe(200);

    const api = (await readEvents({ kinds: ["api"] }))[0];
    const llm = (await readEvents({ kinds: ["llm"] }))[0];
    expect(api).toBeDefined();
    expect((api as { llmCalls: number }).llmCalls).toBe(1);
    expect((api as { tokensTotal: number }).tokensTotal).toBe(200);
    expect(api.requestId).toBe(llm.requestId);
  });

  it("turns a thrown error into a 500 response and logs it", async () => {
    const { NextResponse } = await import("next/server");
    void NextResponse;
    const handler = withTelemetry("trips.plan", async () => {
      throw new Error("kaboom");
    });
    const response = await handler(new Request("http://localhost/api/trips/plan", { method: "POST" }), undefined);
    expect(response.status).toBe(500);
    const errors = await readEvents({ kinds: ["error"] });
    expect(errors).toHaveLength(1);
    const api = (await readEvents({ kinds: ["api"] }))[0];
    expect(api.kind).toBe("api");
    expect((api as { ok: boolean }).ok).toBe(false);
  });
});

describe("summarize", () => {
  const now = Date.now();
  const events: TelemetryEvent[] = [
    { id: "1", kind: "api", ts: new Date(now).toISOString(), requestId: "r1", userId: "u1", userEmail: "u1@x.com", sessionId: "u:u1", country: "US", feature: "trips.plan", method: "POST", route: "/api/trips/plan", status: 200, ok: true, durationMs: 100, llmCalls: 1, externalCalls: 2, tokensTotal: 1500, costUsd: 0.02 },
    { id: "2", kind: "api", ts: new Date(now).toISOString(), requestId: "r2", userId: "u2", userEmail: "u2@x.com", sessionId: "u:u2", country: "FR", feature: "feed.list", method: "GET", route: "/api/feed", status: 500, ok: false, durationMs: 300, llmCalls: 0, externalCalls: 0, tokensTotal: 0, costUsd: 0 },
    { id: "3", kind: "llm", ts: new Date(now).toISOString(), requestId: "r1", userId: "u1", feature: "trips.plan", provider: "openai", model: "gpt-5.5", operation: "trip_plan_draft", promptTokens: 1000, completionTokens: 500, totalTokens: 1500, costUsd: 0.02, durationMs: 80, success: true },
    { id: "4", kind: "external", ts: new Date(now).toISOString(), requestId: "r1", system: "google_places", operation: "searchText", durationMs: 30, success: true },
    { id: "5", kind: "external", ts: new Date(now).toISOString(), requestId: "r1", system: "google_places", operation: "placeDetails", durationMs: 30, success: false },
    { id: "6", kind: "error", ts: new Date(now).toISOString(), requestId: "r2", userId: "u2", userEmail: "u2@x.com", feature: "feed.list", level: "error", message: "feed failed", code: "INTERNAL_ERROR", status: 500 }
  ];

  const summary = summarize(events, { sinceMs: now - 86_400_000, untilMs: now });

  it("totals requests, tokens, cost, errors and uniqueness", () => {
    expect(summary.totals.requests).toBe(2);
    expect(summary.totals.errors).toBe(1);
    expect(summary.totals.errorRate).toBe(0.5);
    expect(summary.totals.totalTokens).toBe(1500);
    expect(summary.totals.costUsd).toBeCloseTo(0.02, 6);
    expect(summary.totals.uniqueUsers).toBe(2);
    expect(summary.totals.uniqueCountries).toBe(2);
    expect(summary.totals.externalCalls).toBe(2);
  });

  it("breaks down by user, feature, country, model and external system", () => {
    const u1 = summary.byUser.find((row) => row.userId === "u1");
    expect(u1?.email).toBe("u1@x.com");
    expect(u1?.totalTokens).toBe(1500);
    expect(u1?.countries).toContain("US");

    expect(summary.byFeature.find((row) => row.feature === "feed.list")?.errors).toBe(1);
    expect(summary.byCountry.find((row) => row.country === "FR")?.requests).toBe(1);
    expect(summary.byModel[0].model).toBe("gpt-5.5");
    expect(summary.byExternal.find((row) => row.system === "google_places")?.failures).toBe(1);
  });

  it("surfaces recent errors and status codes", () => {
    expect(summary.recentErrors).toHaveLength(1);
    expect(summary.recentErrors[0].message).toBe("feed failed");
    expect(summary.statusCodes).toEqual(expect.arrayContaining([{ status: 200, count: 1 }, { status: 500, count: 1 }]));
  });
});

describe("authentication failure reasons", () => {
  const password = "correct-horse-battery";
  beforeEach(() => resetMemoryStore());

  const expectGenericAuthError = (error: unknown): Record<string, unknown> => {
    const failure = error as Record<string, unknown> & { message: string };
    // Identical user-facing message + status regardless of reason (no enumeration).
    expect(failure.message).toBe("Email or password is incorrect.");
    expect(failure.status).toBe(401);
    expect(failure.code).toBe("INVALID_CREDENTIALS");
    return failure;
  };

  it("distinguishes USER_NOT_FOUND in the log while keeping the response generic", async () => {
    const error = await authenticateLocalUser("nobody@example.com", password).catch((caught) => caught);
    expect(expectGenericAuthError(error).reason).toBe("USER_NOT_FOUND");
  });

  it("distinguishes WRONG_PASSWORD and records the attempted email", async () => {
    await registerLocalUser({ email: "ana@example.com", password, name: "Ana" });
    const error = await authenticateLocalUser("ana@example.com", "wrong-password-xx").catch((caught) => caught);
    const failure = expectGenericAuthError(error);
    expect(failure.reason).toBe("WRONG_PASSWORD");
    expect((failure.logContext as { email: string }).email).toBe("ana@example.com");
  });

  it("distinguishes NO_LOCAL_PASSWORD for a Google-only account", async () => {
    await updateStore((database) => {
      database.users.push({
        id: "g-1",
        email: "googler@example.com",
        name: "Googler",
        googleSub: "sub-1",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    });
    const error = await authenticateLocalUser("googler@example.com", password).catch((caught) => caught);
    expect(expectGenericAuthError(error).reason).toBe("NO_LOCAL_PASSWORD");
  });

  it("rate limiter reports the cooldown and scope for the log", () => {
    const key = "login:spammer@example.com:1.2.3.4";
    for (let i = 0; i < 8; i += 1) enforceRateLimit(key, 8);
    let thrown: Record<string, unknown> | undefined;
    try {
      enforceRateLimit(key, 8);
    } catch (caught) {
      thrown = caught as Record<string, unknown>;
    }
    expect(thrown?.code).toBe("RATE_LIMITED");
    const context = thrown?.logContext as { scope: string; retryAfterSeconds: number };
    expect(context.scope).toBe("login");
    expect(context.retryAfterSeconds).toBeGreaterThan(0);
  });
});

describe("requireAdmin", () => {
  afterEach(() => vi.unstubAllEnvs());

  const withHeader = (token: string): Request =>
    new Request("http://localhost/api/admin/metrics", { headers: { "x-admin-token": token } });

  it("allows a matching API token in the x-admin-token header", async () => {
    vi.stubEnv("ADMIN_API_TOKEN", "s3cret");
    vi.stubEnv("ADMIN_EMAILS", "");
    await expect(requireAdmin(withHeader("s3cret"))).resolves.toBeUndefined();
  });

  it("rejects a wrong token", async () => {
    vi.stubEnv("ADMIN_API_TOKEN", "s3cret");
    vi.stubEnv("ADMIN_EMAILS", "");
    await expect(requireAdmin(withHeader("nope"))).rejects.toMatchObject({ code: "ADMIN_REQUIRED" });
  });

  it("ignores a token supplied via the query string (header only)", async () => {
    vi.stubEnv("ADMIN_API_TOKEN", "s3cret");
    vi.stubEnv("ADMIN_EMAILS", "");
    await expect(requireAdmin(new Request("http://localhost/api/admin/metrics?token=s3cret")))
      .rejects.toMatchObject({ code: "ADMIN_REQUIRED" });
  });

  it("rejects when an email allow-list is set but the caller is anonymous", async () => {
    vi.stubEnv("ADMIN_EMAILS", "boss@example.com");
    vi.stubEnv("ADMIN_API_TOKEN", "");
    await expect(requireAdmin(new Request("http://localhost/api/admin/metrics"))).rejects.toMatchObject({ code: "ADMIN_REQUIRED" });
  });

  it("fails closed when nothing is configured, even in development", async () => {
    vi.stubEnv("ADMIN_EMAILS", "");
    vi.stubEnv("ADMIN_API_TOKEN", "");
    vi.stubEnv("NODE_ENV", "development");
    await expect(requireAdmin(new Request("http://localhost/api/admin/metrics")))
      .rejects.toMatchObject({ code: "ADMIN_NOT_CONFIGURED", status: 503 });
  });
});
