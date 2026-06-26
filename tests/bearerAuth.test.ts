import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerLocalUser } from "../src/auth/service";
import { bearerToken, createSession, destroySession, getSessionUser } from "../src/auth/session";
import { resetMemoryStore } from "../src/collaboration/store";

const withHeaders = (headers: Record<string, string>): Request =>
  new Request("http://localhost:3000/api/collaboration/trips", { headers });

describe("bearer-token session auth (native/in-car clients)", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });
  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
  });

  it("parses the bearer token case-insensitively and ignores other schemes", () => {
    expect(bearerToken(withHeaders({ authorization: "Bearer tok-123" }))).toBe("tok-123");
    expect(bearerToken(withHeaders({ authorization: "bearer  tok-123  " }))).toBe("tok-123");
    expect(bearerToken(withHeaders({ authorization: "Basic abc" }))).toBeUndefined();
    expect(bearerToken(withHeaders({}))).toBeUndefined();
  });

  it("resolves the session user from an Authorization: Bearer header", async () => {
    const user = await registerLocalUser({ email: "mobile@example.com", password: "a sufficiently long password", name: "Mobile" });
    const token = await createSession(user.id);

    const resolved = await getSessionUser(withHeaders({ authorization: `Bearer ${token}` }));
    expect(resolved?.id).toBe(user.id);

    // No credential at all → no session.
    expect(await getSessionUser(withHeaders({}))).toBeNull();
    // A garbage token → no session.
    expect(await getSessionUser(withHeaders({ authorization: "Bearer not-a-real-token" }))).toBeNull();
  });

  it("revokes the token via destroySession using the same bearer header", async () => {
    const user = await registerLocalUser({ email: "revoke@example.com", password: "a sufficiently long password", name: "Revoke" });
    const token = await createSession(user.id);
    const request = withHeaders({ authorization: `Bearer ${token}` });

    expect((await getSessionUser(request))?.id).toBe(user.id);
    await destroySession(request);
    expect(await getSessionUser(request)).toBeNull();
  });
});
