import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { authenticateLocalUser, getProfile, registerLocalUser, setLocalPassword, updateProfile } from "../src/auth/service";
import { hashPassword, verifyDecoyPassword, verifyPassword } from "../src/auth/crypto";
import { resetMemoryStore } from "../src/collaboration/store";

/** Best-of-N elapsed time (min reduces scheduler noise) for an async op. */
const fastestMs = async (runs: number, op: () => Promise<unknown>): Promise<number> => {
  let best = Infinity;
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now();
    await op().catch(() => undefined);
    best = Math.min(best, performance.now() - start);
  }
  return best;
};

describe("local accounts and profiles", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });

  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
  });

  it("registers and authenticates a local user with a hashed password", async () => {
    const user = await registerLocalUser({ email: "Traveler@Example.com", password: "a sufficiently long password", name: "Traveler" });
    expect(user.email).toBe("traveler@example.com");
    expect(user.passwordHash).not.toContain("sufficiently");
    await expect(authenticateLocalUser("traveler@example.com", "wrong password")).rejects.toThrow();
    expect((await authenticateLocalUser("traveler@example.com", "a sufficiently long password")).id).toBe(user.id);
  });

  it("persists reusable profile preferences and can add a local password later", async () => {
    const user = await registerLocalUser({ email: "profile@example.com", password: "another long password", name: "Profile User" });
    const profile = await updateProfile(user.id, {
      homeCity: "Berlin",
      defaultPreferences: {
        budgetLevel: "medium",
        interests: ["architecture"],
        foodPreferences: ["vegetarian"],
        accessibilityNeeds: [],
        mustSee: [],
        exclusions: []
      }
    });
    expect(profile.homeCity).toBe("Berlin");
    expect((await getProfile(user.id)).defaultPreferences.foodPreferences).toContain("vegetarian");
    await setLocalPassword(user.id, "replacement long password");
    expect((await authenticateLocalUser("profile@example.com", "replacement long password")).id).toBe(user.id);
  });
});

describe("login resists user-enumeration via timing", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });
  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
  });

  it("verifyDecoyPassword does real scrypt work and always returns false", async () => {
    const { hash, salt } = await hashPassword("a real stored password");
    // Warm up so JIT / first-derivation costs don't skew the comparison.
    await verifyPassword("warm", hash, salt);
    await verifyDecoyPassword("warm");

    const real = await fastestMs(3, () => verifyPassword("guess-guess", hash, salt));
    const decoy = await fastestMs(3, () => verifyDecoyPassword("guess-guess"));

    expect(await verifyDecoyPassword("anything")).toBe(false);
    // A no-op decoy would be ~100x faster; require comparable work to a real verify.
    expect(decoy).toBeGreaterThan(real * 0.3);
  }, 15_000);

  it("a missing account takes about as long as a wrong password", async () => {
    await registerLocalUser({ email: "real@example.com", password: "a sufficiently long password", name: "Real" });
    const long = "a sufficiently long password";

    // Both must reject; warm up both paths first.
    await expect(authenticateLocalUser("ghost@example.com", long)).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    await expect(authenticateLocalUser("real@example.com", "the wrong password")).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });

    const missing = await fastestMs(3, () => authenticateLocalUser("ghost@example.com", long));
    const wrong = await fastestMs(3, () => authenticateLocalUser("real@example.com", "the wrong password"));

    // Without the decoy, the missing-account path would skip scrypt entirely and
    // be dramatically faster; require it to stay within the same order of magnitude.
    expect(missing).toBeGreaterThan(wrong * 0.3);
  });
});

describe("password hashing cost", () => {
  it("tags new hashes with the current scrypt parameters", async () => {
    const { hash } = await hashPassword("a sufficiently long password");
    expect(hash.startsWith("scrypt$32768$8$1$")).toBe(true);
  });

  it("still verifies legacy bare-hex (default-cost) hashes for back-compat", async () => {
    const { scryptSync, randomBytes } = await import("node:crypto");
    const salt = randomBytes(16).toString("hex");
    // A hash in the pre-upgrade format: bare hex, Node's default scrypt cost (N=16384).
    const legacyHash = scryptSync("a legacy password", salt, 64).toString("hex");
    expect(await verifyPassword("a legacy password", legacyHash, salt)).toBe(true);
    expect(await verifyPassword("the wrong password", legacyHash, salt)).toBe(false);
  });
});
