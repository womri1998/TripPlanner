import { describe, expect, it } from "vitest";
import { apiErrorResponse } from "../src/server/api";
import { ExternalServiceError } from "../src/tools/errors";

describe("apiErrorResponse returns client-safe bodies", () => {
  it("genericizes an unexpected (uncoded) error and hides its raw message", async () => {
    const response = apiErrorResponse(new Error("connect ECONNREFUSED 10.0.0.5:5432 — internal detail"));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.code).toBe("INTERNAL_ERROR");
    expect(body.error).not.toContain("ECONNREFUSED");
    expect(body.error).not.toContain("10.0.0.5");
  });

  it("keeps the user-facing message for a deliberately coded error", async () => {
    const response = apiErrorResponse(
      Object.assign(new Error("Invite code is invalid."), { status: 404, code: "INVALID_INVITE" })
    );
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error).toBe("Invite code is invalid.");
    expect(body.code).toBe("INVALID_INVITE");
  });

  it("does not leak raw upstream details from an ExternalServiceError", async () => {
    const response = apiErrorResponse(
      new ExternalServiceError("LLM_FAILURE", "Planning request failed.", 502, "raw upstream: rate limit org-12345")
    );
    const body = await response.json();
    expect(body.error).toBe("Planning request failed.");
    expect(body.details).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("org-12345");
  });
});
