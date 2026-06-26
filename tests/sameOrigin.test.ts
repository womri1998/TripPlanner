import { describe, expect, it } from "vitest";
import { requireSameOrigin } from "../src/server/api";

const post = (headers: Record<string, string>): Request =>
  new Request("http://localhost:3000/api/social/follow", { method: "POST", headers });

const expectRejected = (request: Request): void => {
  expect(() => requireSameOrigin(request)).toThrowError(/cross-origin/i);
  try {
    requireSameOrigin(request);
  } catch (error) {
    expect((error as { code?: string; status?: number }).code).toBe("INVALID_ORIGIN");
    expect((error as { status?: number }).status).toBe(403);
  }
};

describe("requireSameOrigin (CSRF guard)", () => {
  it("allows a matching Origin", () => {
    expect(() => requireSameOrigin(post({ origin: "http://localhost:3000" }))).not.toThrow();
  });

  it("rejects a mismatched Origin", () => {
    expectRejected(post({ origin: "https://evil.example" }));
  });

  it("falls back to Referer when Origin is absent", () => {
    expect(() => requireSameOrigin(post({ referer: "http://localhost:3000/trips" }))).not.toThrow();
  });

  it("rejects a mismatched Referer", () => {
    expectRejected(post({ referer: "https://evil.example/page" }));
  });

  it("rejects when neither Origin nor Referer is present (the closed gap)", () => {
    expectRejected(post({}));
  });

  it("rejects an unparseable Referer", () => {
    expectRejected(post({ referer: "not a url" }));
  });

  it("exempts a bearer-authenticated request even cross-origin (no ambient credential, no CSRF)", () => {
    expect(() => requireSameOrigin(post({ authorization: "Bearer abc.def", origin: "https://evil.example" }))).not.toThrow();
    expect(() => requireSameOrigin(post({ authorization: "bearer abc.def" }))).not.toThrow();
  });

  it("still enforces same-origin when the Authorization header is not a bearer token", () => {
    expectRejected(post({ authorization: "Basic dXNlcjpwYXNz", origin: "https://evil.example" }));
  });
});
