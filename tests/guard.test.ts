import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "../src/server/clientIp";
import { enforceBodyLimit, rateLimitIdentity } from "../src/server/guard";

const requestWith = (headers: Record<string, string>): Request =>
  new Request("http://localhost/api/trips/plan", { method: "POST", headers });

describe("clientIp (trusted source for rate limiting)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("ignores client-spoofed X-Forwarded-For entries behind one proxy", () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    // The proxy appends the real peer on the right; the left entries are attacker-supplied.
    const a = clientIp(requestWith({ "x-forwarded-for": "1.1.1.1, 203.0.113.7" }));
    const b = clientIp(requestWith({ "x-forwarded-for": "2.2.2.2, 203.0.113.7" }));
    expect(a).toBe("203.0.113.7");
    // Same real client => same bucket, regardless of the spoofed prefix (the bypass is closed).
    expect(a).toBe(b);
  });

  it("honours additional trusted proxy hops", () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "2");
    expect(clientIp(requestWith({ "x-forwarded-for": "9.9.9.9, 203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
  });

  it("prefers infrastructure-set single-value headers", () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    expect(clientIp(requestWith({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "1.1.1.1" }))).toBe("198.51.100.4");
  });

  it("trusts no forwarding header when directly exposed (hops=0)", () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "0");
    expect(clientIp(requestWith({ "x-forwarded-for": "1.1.1.1", "x-real-ip": "2.2.2.2" }))).toBe("unknown");
  });
});

describe("rate-limit identity", () => {
  it("falls back to the client IP outside an authenticated request context", () => {
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    expect(rateLimitIdentity(requestWith({ "x-forwarded-for": "203.0.113.7" }))).toBe("ip:203.0.113.7");
    vi.unstubAllEnvs();
  });
});

describe("enforceBodyLimit", () => {
  it("rejects an over-large declared body with 413", () => {
    const request = requestWith({ "content-length": String(2 * 1024 * 1024) });
    const error = (() => {
      try {
        enforceBodyLimit(request, 64 * 1024);
      } catch (caught) {
        return caught as { status?: number; code?: string };
      }
    })();
    expect(error?.status).toBe(413);
    expect(error?.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("allows a small body", () => {
    expect(() => enforceBodyLimit(requestWith({ "content-length": "512" }), 64 * 1024)).not.toThrow();
  });
});
