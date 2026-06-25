import { createHash, randomBytes, type ScryptOptions, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString("base64url");
export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");
export const pkceChallenge = (verifier: string): string => createHash("sha256").update(verifier).digest("base64url");

// scrypt cost parameters. N is the CPU/memory work factor; 2^15 follows current
// OWASP guidance and ~doubles the prior Node default (2^14). maxmem must be
// raised to fit (~128 * N * r bytes); the 32 MiB default is too small for this N.
type ScryptParams = { N: number; r: number; p: number };
const CURRENT: ScryptParams = { N: 32768, r: 8, p: 1 };
// Hashes written before parameters were recorded used Node's scrypt defaults.
const LEGACY: ScryptParams = { N: 16384, r: 8, p: 1 };
const KEYLEN = 64;
const MAXMEM = 64 * 1024 * 1024;

const derive = (password: string, salt: string, params: ScryptParams): Promise<Buffer> => {
  const options: ScryptOptions = { ...params, maxmem: MAXMEM };
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEYLEN, options, (error, derivedKey) =>
      error ? reject(error) : resolve(derivedKey)
    );
  });
};

/**
 * Parse a stored hash. New hashes are tagged "scrypt$<N>$<r>$<p>$<hex>" so the
 * cost is self-describing; a bare hex string is a legacy hash and is verified
 * with the legacy parameters, so existing passwords keep working after the bump.
 */
const parseStoredHash = (stored: string): { params: ScryptParams; hex: string } => {
  if (stored.startsWith("scrypt$")) {
    const [, n, r, p, hex] = stored.split("$");
    return { params: { N: Number(n), r: Number(r), p: Number(p) }, hex };
  }
  return { params: LEGACY, hex: stored };
};

export const hashPassword = async (password: string): Promise<{ hash: string; salt: string }> => {
  const salt = randomBytes(16).toString("hex");
  const derived = await derive(password, salt, CURRENT);
  return { hash: `scrypt$${CURRENT.N}$${CURRENT.r}$${CURRENT.p}$${derived.toString("hex")}`, salt };
};

export const verifyPassword = async (password: string, hash: string, salt: string): Promise<boolean> => {
  const { params, hex } = parseStoredHash(hash);
  const derived = await derive(password, salt, params);
  const expected = Buffer.from(hex, "hex");
  return expected.length === derived.length && timingSafeEqual(expected, derived);
};

// A constant decoy credential, derived once on first use (memoized so concurrent
// logins don't race to derive it).
let decoyCredential: Promise<{ hash: string; salt: string }> | null = null;

/**
 * Verify `password` against a constant decoy credential, always returning false.
 * Call this on the login path when the account is missing or has no local
 * password, so every attempt performs exactly one scrypt of identical cost —
 * equalizing the response time so it can't reveal whether an email is
 * registered (user enumeration).
 */
export const verifyDecoyPassword = async (password: string): Promise<false> => {
  decoyCredential ??= hashPassword("tripplanner-login-decoy");
  const { hash, salt } = await decoyCredential;
  await verifyPassword(password, hash, salt);
  return false;
};
