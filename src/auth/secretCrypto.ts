import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

/**
 * Authenticated encryption for secrets stored at rest (Google OAuth refresh /
 * access tokens). AES-256-GCM with a per-value random IV; the key is derived
 * once from `TRIPPLANNER_ENCRYPTION_KEY` via scrypt.
 *
 * Encrypted values are tagged with a {@link PREFIX} so the format is
 * self-describing and migration is transparent:
 *  - a value WITHOUT the prefix is treated as legacy plaintext on read and
 *    upgraded to ciphertext on the next write,
 *  - a value WITH the prefix is decrypted (and tamper-detected by GCM).
 *
 * When no key is configured we fail closed in production (refuse to write a
 * plaintext secret) but stay plaintext-with-a-warning in development, so the
 * core app keeps working locally and only the optional Gmail/Calendar features
 * require the key.
 */

const PREFIX = "enc:v1:";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
// Fixed salt: key derivation must be deterministic so the same env secret always
// yields the same key. Confidentiality rests on the secret, not the salt.
const KEY_SALT = "tripplanner.secret.kdf.v1";

let cachedKey: Buffer | null = null;
let cachedSecret: string | undefined;
let warnedPlaintext = false;

const keyFromEnv = (): Buffer | null => {
  const secret = process.env.TRIPPLANNER_ENCRYPTION_KEY;
  if (!secret) return null;
  if (cachedKey && cachedSecret === secret) return cachedKey;
  cachedKey = scryptSync(secret, KEY_SALT, 32);
  cachedSecret = secret;
  return cachedKey;
};

const missingKeyError = (action: string) =>
  Object.assign(new Error(`TRIPPLANNER_ENCRYPTION_KEY must be set to ${action} stored OAuth tokens.`), {
    status: 503,
    code: "ENCRYPTION_KEY_MISSING"
  });

/** True when at-rest encryption is active (a key is configured). */
export const isSecretEncryptionEnabled = (): boolean => Boolean(process.env.TRIPPLANNER_ENCRYPTION_KEY);

export const encryptSecret = (plaintext: string): string => {
  // Idempotent: never double-encrypt an already-tagged value (so rewriting a DB
  // whose tokens are already encrypted needs no key).
  if (plaintext.startsWith(PREFIX)) return plaintext;

  const key = keyFromEnv();
  if (!key) {
    if (process.env.NODE_ENV === "production") throw missingKeyError("encrypt");
    if (!warnedPlaintext) {
      warnedPlaintext = true;
      console.warn(
        "[secret-crypto] TRIPPLANNER_ENCRYPTION_KEY is not set — OAuth tokens are stored UNENCRYPTED. Set it before any real deployment."
      );
    }
    return plaintext;
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, ciphertext]).toString("base64");
};

export const decryptSecret = (value: string): string => {
  if (!value.startsWith(PREFIX)) return value; // legacy plaintext

  const key = keyFromEnv();
  if (!key) throw missingKeyError("read");

  const raw = Buffer.from(value.slice(PREFIX.length), "base64");
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = raw.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    // GCM tag mismatch: wrong key or tampered ciphertext. Fail closed.
    throw Object.assign(new Error("Stored OAuth token could not be decrypted (wrong key or corrupted data)."), {
      status: 500,
      code: "ENCRYPTION_DECRYPT_FAILED"
    });
  }
};
