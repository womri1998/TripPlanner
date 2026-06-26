import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { consumeGoogleCallback, createGoogleAuthorization, signInWithGoogleIdToken } from "../src/auth/google";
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

describe("native Google sign-in (ID token)", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    process.env.GOOGLE_OAUTH_CLIENT_ID = "google-client";
    resetMemoryStore();
  });
  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_NATIVE_CLIENT_IDS;
    vi.unstubAllGlobals();
  });

  const tokeninfo = (overrides: Record<string, string> = {}): Response =>
    new Response(JSON.stringify({
      sub: "google-subject",
      email: "g@example.com",
      email_verified: "true",
      name: "Google User",
      aud: "google-client",
      iss: "https://accounts.google.com",
      exp: String(Math.floor(Date.now() / 1000) + 3600),
      ...overrides
    }), { status: 200 });

  it("verifies an ID token and creates a new Google user", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(tokeninfo()));
    const user = await signInWithGoogleIdToken("id-token");
    expect(user.googleSub).toBe("google-subject");
    expect(user.email).toBe("g@example.com");
  });

  it("links a verified Google identity to an existing local account by email", async () => {
    const local = await registerLocalUser({ email: "g@example.com", password: "local password long", name: "Local" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(tokeninfo()));
    const user = await signInWithGoogleIdToken("id-token");
    expect(user.id).toBe(local.id);
    expect(user.googleSub).toBe("google-subject");
  });

  it("accepts a native client ID from GOOGLE_OAUTH_NATIVE_CLIENT_IDS", async () => {
    process.env.GOOGLE_OAUTH_NATIVE_CLIENT_IDS = "ios-client, web-client";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(tokeninfo({ aud: "ios-client" })));
    const user = await signInWithGoogleIdToken("id-token");
    expect(user.googleSub).toBe("google-subject");
  });

  it("rejects a token whose audience is not allowlisted", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(tokeninfo({ aud: "someone-else" })));
    await expect(signInWithGoogleIdToken("id-token")).rejects.toMatchObject({ code: "INVALID_GOOGLE_IDENTITY", reason: "audience_mismatch" });
  });

  it("rejects an unverified email", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(tokeninfo({ email_verified: "false" })));
    await expect(signInWithGoogleIdToken("id-token")).rejects.toMatchObject({ reason: "email_unverified" });
  });
});
