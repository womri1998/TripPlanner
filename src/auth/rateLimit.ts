const attempts = new Map<string, { count: number; resetAt: number }>();

export const enforceRateLimit = (key: string, limit = 8, windowMs = 10 * 60_000): void => {
  const now = Date.now();
  const current = attempts.get(key);
  if (!current || current.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (current.count >= limit) {
    const retryAfterSeconds = Math.ceil((current.resetAt - now) / 1000);
    const scope = key.split(":")[0];
    throw Object.assign(new Error("Too many attempts. Please wait before trying again."), {
      status: 429,
      code: "RATE_LIMITED",
      logMessage: `Rate limit hit on "${scope}" (${current.count}/${limit} attempts); ${retryAfterSeconds}s cooldown.`,
      logContext: { scope, key, attempts: current.count, limit, retryAfterSeconds }
    });
  }
  current.count += 1;
};
