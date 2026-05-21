import { describe, expect, it } from "vitest";
import { tripRequestSchema } from "../src/domain/schemas";

describe("tripRequestSchema", () => {
  it("accepts a minimal valid request", () => {
    expect(() => tripRequestSchema.parse({ destination: "Rome" })).not.toThrow();
  });

  it("rejects empty destination", () => {
    expect(() => tripRequestSchema.parse({ destination: "" })).toThrow();
  });
});
