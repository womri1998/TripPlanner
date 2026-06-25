import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret, isSecretEncryptionEnabled } from "../src/auth/secretCrypto";
import { readStore, resetMemoryStore, updateStore } from "../src/collaboration/store";

const TEST_KEY = "test-encryption-key-please-rotate";

describe("secret encryption", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("round-trips a value and tags the ciphertext", () => {
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", TEST_KEY);
    const secret = "1//0gSuperSecretRefreshToken";
    const encrypted = encryptSecret(secret);
    expect(encrypted.startsWith("enc:v1:")).toBe(true);
    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
  });

  it("uses a fresh IV so equal plaintexts encrypt differently", () => {
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", TEST_KEY);
    expect(encryptSecret("same")).not.toBe(encryptSecret("same"));
  });

  it("is idempotent — never double-encrypts an already-tagged value", () => {
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", TEST_KEY);
    const once = encryptSecret("token");
    expect(encryptSecret(once)).toBe(once);
  });

  it("passes legacy plaintext through on decrypt", () => {
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", TEST_KEY);
    expect(decryptSecret("1//legacy-plaintext")).toBe("1//legacy-plaintext");
  });

  it("fails closed on a tampered ciphertext (GCM auth tag)", () => {
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", TEST_KEY);
    const encrypted = encryptSecret("token");
    const tampered = `${encrypted.slice(0, -4)}AAAA`;
    expect(() => decryptSecret(tampered)).toThrowError(/could not be decrypted/i);
  });

  it("cannot be decrypted with the wrong key", () => {
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", TEST_KEY);
    const encrypted = encryptSecret("token");
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", "a-different-key");
    expect(() => decryptSecret(encrypted)).toThrow();
  });

  it("refuses to store plaintext secrets in production without a key", () => {
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(isSecretEncryptionEnabled()).toBe(false);
    const error = (() => {
      try {
        encryptSecret("token");
      } catch (caught) {
        return caught as { code?: string; status?: number };
      }
    })();
    expect(error?.code).toBe("ENCRYPTION_KEY_MISSING");
    expect(error?.status).toBe(503);
  });

  it("allows plaintext in development without a key (local convenience)", () => {
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(encryptSecret("token")).toBe("token");
  });
});

describe("OAuth tokens encrypted at rest in the data file", () => {
  afterEach(async () => {
    vi.unstubAllEnvs();
    resetMemoryStore();
  });

  it("writes ciphertext to disk and decrypts transparently on read", async () => {
    const file = path.join(tmpdir(), `tripplanner-secret-${randomUUID()}.json`);
    vi.stubEnv("TRIPPLANNER_DATA_FILE", file);
    vi.stubEnv("TRIPPLANNER_ENCRYPTION_KEY", TEST_KEY);
    const refreshToken = "1//0gPlaintextRefreshTokenThatMustNotLeak";

    try {
      await updateStore((database) => {
        const now = new Date().toISOString();
        database.gmailConnections.push({
          userId: "u1",
          refreshToken,
          accessToken: "ya29.plaintext-access-token",
          scope: "https://www.googleapis.com/auth/gmail.readonly",
          connectedAt: now,
          updatedAt: now
        });
      });

      // On disk: the raw tokens must not appear; the encrypted tag must.
      const raw = await readFile(file, "utf8");
      expect(raw).not.toContain(refreshToken);
      expect(raw).not.toContain("ya29.plaintext-access-token");
      expect(raw).toContain("enc:v1:");

      // Through the store: tokens come back decrypted.
      const stored = await readStore((database) => database.gmailConnections[0]);
      expect(stored?.refreshToken).toBe(refreshToken);
      expect(stored?.accessToken).toBe("ya29.plaintext-access-token");
    } finally {
      await rm(file, { force: true });
    }
  });
});
