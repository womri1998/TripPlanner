import { describe, expect, it } from "vitest";
import { ApiError, createApiClient, type Fetcher, type HttpResponse } from "@tripplanner/core/api";

const ok = (body: unknown): HttpResponse => ({ ok: true, status: 200, json: async () => body, text: async () => "" });
const fail = (status: number, body: unknown): HttpResponse => ({ ok: false, status, json: async () => body, text: async () => "" });

// Compile-time proof that a platform's global fetch is assignable to our Fetcher
// (so web/RN/Node can pass `fetch` directly). Node 18+ provides a global fetch.
const _platformFetchIsCompatible: Fetcher = fetch;
void _platformFetchIsCompatible;

describe("core API client", () => {
  it("prefixes the base URL, attaches the bearer token, and parses JSON", async () => {
    const calls: { url: string; headers?: Record<string, string> }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, headers: init?.headers });
      return ok([{ id: "t1", title: "Kyoto", destination: "Kyoto" }]);
    };
    const client = createApiClient({ baseUrl: "http://10.0.0.5:3000/", fetch: stub, getToken: () => "tok-123" });

    const trips = await client.listTrips();
    expect(trips[0].id).toBe("t1");
    expect(calls[0].url).toBe("http://10.0.0.5:3000/api/collaboration/trips");
    expect(calls[0].headers?.authorization).toBe("Bearer tok-123");
  });

  it("omits the Authorization header when there is no token", async () => {
    let seen: Record<string, string> | undefined;
    const stub: Fetcher = async (_url, init) => { seen = init?.headers; return ok({ user: null }); };
    await createApiClient({ baseUrl: "http://x:3000", fetch: stub }).session();
    expect(seen?.authorization).toBeUndefined();
  });

  it("posts credentials to /api/auth/token on login", async () => {
    let body: string | undefined;
    const stub: Fetcher = async (url, init) => {
      expect(url).toBe("http://x:3000/api/auth/token");
      body = init?.body;
      return ok({ user: { id: "u1", email: "a@b.com" }, token: "tok" });
    };
    const result = await createApiClient({ baseUrl: "http://x:3000", fetch: stub }).login("a@b.com", "pw-secret");
    expect(result.token).toBe("tok");
    expect(JSON.parse(body!)).toEqual({ email: "a@b.com", password: "pw-secret" });
  });

  it("wraps consult as { messages, request } and posts to /api/planner/consult", async () => {
    let url = "";
    let body: string | undefined;
    const stub: Fetcher = async (u, init) => {
      url = u;
      body = init?.body;
      return ok({ assistantMessage: "Where to?", requestPatch: {}, readiness: "needs_more_information", missingFields: [] });
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });
    const result = await client.consult([{ role: "user", content: "plan Kyoto" }], { destination: "Kyoto" });
    expect(result.readiness).toBe("needs_more_information");
    expect(url).toBe("http://x:3000/api/planner/consult");
    expect(JSON.parse(body!)).toEqual({ messages: [{ role: "user", content: "plan Kyoto" }], request: { destination: "Kyoto" } });
  });

  it("posts the raw request to /api/trips/plan when generating", async () => {
    let body: string | undefined;
    const stub: Fetcher = async (u, init) => {
      expect(u).toBe("http://x:3000/api/trips/plan");
      body = init?.body;
      return ok({ id: "p1", title: "Kyoto", days: [] });
    };
    await createApiClient({ baseUrl: "http://x:3000", fetch: stub }).generatePlan({ destination: "Kyoto" } as never);
    expect(JSON.parse(body!).destination).toBe("Kyoto");
  });

  it("posts { request, plan, instruction } to /api/trips/refine", async () => {
    let url = "";
    let body: string | undefined;
    const stub: Fetcher = async (u, init) => {
      url = u;
      body = init?.body;
      return ok({ plan: { id: "p2", title: "Kyoto", days: [] }, assistantMessage: "Eased day 2." });
    };
    const result = await createApiClient({ baseUrl: "http://x:3000", fetch: stub }).refine({
      request: { destination: "Kyoto" },
      plan: { id: "p1", days: [] } as never,
      instruction: "make day 2 relaxed"
    });
    expect(result.assistantMessage).toBe("Eased day 2.");
    expect(url).toBe("http://x:3000/api/trips/refine");
    expect(JSON.parse(body!).instruction).toBe("make day 2 relaxed");
  });

  it("PATCHes /api/collaboration/trips/{id} to save an updated plan", async () => {
    let method = "";
    let url = "";
    const stub: Fetcher = async (u, init) => {
      url = u;
      method = init?.method ?? "GET";
      return ok({ id: "t1", title: "Kyoto" });
    };
    await createApiClient({ baseUrl: "http://x:3000", fetch: stub }).updateTrip("t1", { plan: { id: "p2" } as never });
    expect(method).toBe("PATCH");
    expect(url).toBe("http://x:3000/api/collaboration/trips/t1");
  });

  it("gets and PATCHes the profile", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body });
      return ok({ userId: "u1", displayName: "Mo", bio: "", homeCity: "Berlin", defaultPreferences: { interests: [], foodPreferences: [], mealHistory: [], accessibilityNeeds: [], mustSee: [], exclusions: [] } });
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });

    const profile = await client.getProfile();
    expect(profile.homeCity).toBe("Berlin");
    expect(calls[0]).toMatchObject({ url: "http://x:3000/api/profile", method: "GET" });

    await client.updateProfile({ homeCity: "Kyoto", defaultPreferences: { interests: ["food"] } });
    expect(calls[1].method).toBe("PATCH");
    expect(JSON.parse(calls[1].body!).defaultPreferences.interests).toEqual(["food"]);
  });

  it("hits the right collaboration endpoints (join, vote, role, group rebuild)", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body });
      return ok({ id: "x" });
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });

    await client.joinTrip("ABCD1234");
    await client.votePoll("t1", "p1", ["o2"]);
    await client.closePoll("t1", "p1");
    await client.changeMemberRole("t1", "u2", "editor");
    await client.regenerateGroup("t1");

    expect(calls[0]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/join", method: "POST" });
    expect(JSON.parse(calls[0].body!)).toEqual({ inviteCode: "ABCD1234" });
    expect(calls[1]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/polls/p1/vote", method: "POST" });
    expect(JSON.parse(calls[1].body!)).toEqual({ optionIds: ["o2"] });
    expect(calls[2]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/polls/p1/close", method: "POST" });
    expect(calls[3]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/members/u2", method: "PATCH" });
    expect(JSON.parse(calls[3].body!)).toEqual({ role: "editor" });
    expect(calls[4]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/generate", method: "POST" });
  });

  it("hits the right preferences / versions / proposals endpoints", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body });
      return ok({ id: "x" });
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });

    await client.updateMemberPreferences("t1", { interests: ["food"] });
    await client.listVersions("t1");
    await client.restoreVersion("t1", "v9");
    await client.listProposals("t1");
    await client.commentOnProposal("t1", "pr1", "nice");
    await client.decideProposal("t1", "pr1", "approve");

    expect(calls[0]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/preferences", method: "PATCH" });
    expect(calls[1]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/versions", method: "GET" });
    expect(calls[2]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/versions/v9/restore", method: "POST" });
    expect(calls[3]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/proposals", method: "GET" });
    expect(calls[4]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/proposals/pr1/comments", method: "POST" });
    expect(JSON.parse(calls[4].body!)).toEqual({ text: "nice" });
    expect(calls[5]).toMatchObject({ url: "http://x:3000/api/collaboration/trips/t1/proposals/pr1/decide", method: "POST" });
    expect(JSON.parse(calls[5].body!)).toEqual({ decision: "approve" });
  });

  it("hits the right Gmail endpoints (status, connect URL, scan, apply, disconnect)", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body });
      return ok({ connected: true });
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });
    const plan = { id: "p1", days: [] } as never;

    await client.gmailStatus();
    await client.gmailAuthUrl();
    await client.scanGmail(plan);
    await client.applyGmail(plan, [{ id: "pr0" } as never]);
    await client.gmailDisconnect();

    expect(calls[0]).toMatchObject({ url: "http://x:3000/api/gmail/status", method: "GET" });
    expect(calls[1]).toMatchObject({ url: "http://x:3000/api/gmail/google/start?mode=native", method: "GET" });
    expect(calls[2]).toMatchObject({ url: "http://x:3000/api/gmail/scan", method: "POST" });
    expect(calls[3]).toMatchObject({ url: "http://x:3000/api/gmail/apply", method: "POST" });
    expect(JSON.parse(calls[3].body!).proposals).toHaveLength(1);
    expect(calls[4]).toMatchObject({ url: "http://x:3000/api/gmail/status", method: "DELETE" });
  });

  it("hits the right Calendar endpoints (status, connect URL, sync scopes, disconnect)", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body });
      return ok({ scope: "user", summary: {} });
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });
    const plan = { id: "p1", days: [] } as never;

    await client.calendarStatus();
    await client.calendarAuthUrl();
    await client.syncCalendar(plan);
    await client.syncCalendar(plan, "trip");
    await client.calendarDisconnect();

    expect(calls[0]).toMatchObject({ url: "http://x:3000/api/calendar/status", method: "GET" });
    expect(calls[1]).toMatchObject({ url: "http://x:3000/api/calendar/google/start?mode=native", method: "GET" });
    expect(calls[2]).toMatchObject({ url: "http://x:3000/api/calendar/sync", method: "POST" });
    expect(JSON.parse(calls[2].body!).scope).toBe("user");
    expect(JSON.parse(calls[3].body!).scope).toBe("trip");
    expect(calls[4]).toMatchObject({ url: "http://x:3000/api/calendar/status", method: "DELETE" });
  });

  it("hits the right social endpoints (feed, profile, public trip, follow/unfollow)", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body });
      return ok({});
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });

    await client.getFeed();
    await client.getPublicProfile("u2");
    await client.getPublicTrip("t9");
    await client.followUser("u2");
    await client.unfollowUser("u2");

    expect(calls[0]).toMatchObject({ url: "http://x:3000/api/feed", method: "GET" });
    expect(calls[1]).toMatchObject({ url: "http://x:3000/api/social/users/u2", method: "GET" });
    expect(calls[2]).toMatchObject({ url: "http://x:3000/api/social/trips/t9", method: "GET" });
    expect(calls[3]).toMatchObject({ url: "http://x:3000/api/social/follow", method: "POST" });
    expect(JSON.parse(calls[3].body!)).toEqual({ userId: "u2" });
    expect(calls[4]).toMatchObject({ url: "http://x:3000/api/social/follow", method: "DELETE" });
  });

  it("builds the events query string", async () => {
    let url = "";
    const stub: Fetcher = async (u) => { url = u; return ok({ events: [] }); };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });

    await client.getEvents({ near: "Tokyo", start: "2026-07-01", limit: 20 });
    expect(url).toBe("http://x:3000/api/events?near=Tokyo&start=2026-07-01&limit=20");

    await client.getEvents();
    expect(url).toBe("http://x:3000/api/events");
  });

  it("hits the right weather endpoints (refresh, rain-proof)", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body });
      return ok({ changed: false, changedDays: [], newlyAtRiskDays: [] });
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });

    await client.refreshWeather("t1");
    await client.rainProofDay({ id: "p1", days: [] } as never, 2);

    expect(calls[0]).toMatchObject({ url: "http://x:3000/api/trips/t1/refresh-weather", method: "POST" });
    expect(calls[1]).toMatchObject({ url: "http://x:3000/api/trips/rain-proof", method: "POST" });
    expect(JSON.parse(calls[1].body!).dayNumber).toBe(2);
  });

  it("hits the right notifications endpoints (list, mark read all / by id)", async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const stub: Fetcher = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body });
      return ok({ updated: 0 });
    };
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });

    await client.getNotifications();
    await client.markNotificationsRead();
    await client.markNotificationsRead(["n1", "n2"]);

    expect(calls[0]).toMatchObject({ url: "http://x:3000/api/notifications", method: "GET" });
    expect(calls[1]).toMatchObject({ url: "http://x:3000/api/notifications/read", method: "POST" });
    expect(JSON.parse(calls[1].body!)).toEqual({});
    expect(JSON.parse(calls[2].body!)).toEqual({ ids: ["n1", "n2"] });
  });

  it("raises ApiError carrying the server status and code on failure", async () => {
    const stub: Fetcher = async () => fail(401, { error: "Authentication required.", code: "UNAUTHENTICATED" });
    const client = createApiClient({ baseUrl: "http://x:3000", fetch: stub });
    await expect(client.listTrips()).rejects.toBeInstanceOf(ApiError);
    await expect(client.listTrips()).rejects.toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
  });
});
