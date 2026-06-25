import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeGoogleCallback, createGoogleAuthorization } from "../src/auth/google";
import { registerLocalUser } from "../src/auth/service";
import { resetMemoryStore } from "../src/collaboration/store";

describe("Google account linking", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    process.env.GOOGLE_OAUTH_CLIENT_ID = "google-client";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "google-secret";
    resetMemoryStore();
  });

  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    vi.unstubAllGlobals();
  });

  it("uses state, PKCE, nonce, and links a verified Google identity to a local account", async () => {
    const local = await registerLocalUser({ email: "linked@example.com", password: "local password long", name: "Linked User" });
    const authorization = await createGoogleAuthorization("http://localhost:3000", "link", local.id, "/");
    const url = new URL(authorization);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBeTruthy();
    expect(url.searchParams.get("nonce")).toBeTruthy();

    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id_token: "signed-token" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        sub: "google-subject",
        email: "linked@example.com",
        email_verified: "true",
        name: "Linked User",
        aud: "google-client",
        iss: "https://accounts.google.com",
        exp: String(Math.floor(Date.now() / 1000) + 3600),
        nonce: url.searchParams.get("nonce")
      }), { status: 200 })));

    const result = await consumeGoogleCallback(url.searchParams.get("state")!, "authorization-code");
    expect(result.user.id).toBe(local.id);
    expect(result.user.googleSub).toBe("google-subject");
  });
});
