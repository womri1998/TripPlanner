import { describe, expect, it } from "vitest";
import { safeReturnPath } from "../src/auth/safeRedirect";

describe("safeReturnPath", () => {
  it("preserves genuine in-app paths (with query and fragment)", () => {
    expect(safeReturnPath("/trips/123")).toBe("/trips/123");
    expect(safeReturnPath("/trips/123?tab=routing#day-2")).toBe("/trips/123?tab=routing#day-2");
    expect(safeReturnPath("dashboard")).toBe("/dashboard");
  });

  it("rejects empty / missing values", () => {
    expect(safeReturnPath(null)).toBe("/");
    expect(safeReturnPath(undefined)).toBe("/");
    expect(safeReturnPath("")).toBe("/");
  });

  it("blocks protocol-relative and absolute URLs", () => {
    expect(safeReturnPath("//evil.com")).toBe("/");
    expect(safeReturnPath("https://evil.com")).toBe("/");
    expect(safeReturnPath("http://evil.com/path")).toBe("/");
  });

  it("blocks the embedded control-char bypass the prefix check missed", () => {
    // new URL() strips tab/newline/CR, so these slip past startsWith("//").
    expect(safeReturnPath("/\t//evil.com")).toBe("/");
    expect(safeReturnPath("/\n//evil.com")).toBe("/");
    expect(safeReturnPath("/\r//evil.com")).toBe("/");
  });

  it("blocks dot-segment and backslash host tricks", () => {
    expect(safeReturnPath("/.//evil.com")).toBe("/");
    expect(safeReturnPath("/..//evil.com")).toBe("/");
    expect(safeReturnPath("/\\evil.com")).toBe("/");
  });

  it("blocks non-http schemes", () => {
    expect(safeReturnPath("javascript:alert(1)")).toBe("/");
    expect(safeReturnPath("data:text/html,<script>1</script>")).toBe("/");
  });

  it("never yields a value that re-resolves off-origin at redirect time", () => {
    const origin = "http://localhost:3000";
    for (const attack of ["//evil.com", "/\t//evil.com", "https://evil.com", "/.//evil.com", "/\\evil.com"]) {
      const safe = safeReturnPath(attack);
      expect(new URL(safe, origin).origin).toBe(origin);
    }
  });
});
