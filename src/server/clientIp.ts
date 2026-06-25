/**
 * Derive a *trustworthy* client IP for rate-limiting from forwarding headers.
 *
 * `X-Forwarded-For` is a client-appendable list: the LEFT-most entries are
 * whatever the original caller chose to send (fully spoofable), and each proxy
 * APPENDS the peer address it actually observed on the right. The trustworthy
 * entry is therefore the Nth from the right, where N is the number of proxies in
 * front of this app (`TRUSTED_PROXY_HOPS`, default 1 for a single edge/reverse
 * proxy). Naive code that reads `xff.split(",")[0]` takes the left-most,
 * client-controlled value — letting an attacker rotate the header to mint an
 * unlimited number of distinct rate-limit buckets and bypass throttling
 * entirely (the original login brute-force bypass).
 *
 * Provider-set single-value headers (`cf-connecting-ip`, `x-real-ip`) are
 * written by infrastructure and cannot be appended to by the client, so we
 * prefer them when a proxy is present.
 *
 * Set `TRUSTED_PROXY_HOPS=0` when the app is exposed directly (no proxy in
 * front): no forwarding header is then verifiable, so we deliberately fall back
 * to a single shared bucket rather than trusting attacker-supplied values.
 */

const trustedHops = (): number => {
  const raw = process.env.TRUSTED_PROXY_HOPS;
  if (raw === undefined) return 1;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : 1;
};

export const clientIp = (request: Request): string => {
  const hops = trustedHops();
  // Direct exposure: forwarding headers are unverifiable, so trust none of them.
  if (hops <= 0) return "unknown";

  const headers = request.headers;
  const direct = headers.get("cf-connecting-ip") ?? headers.get("x-real-ip");
  if (direct?.trim()) return direct.trim();

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const chain = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
    // The address observed by our outermost trusted proxy, counting from the right.
    const trusted = chain[chain.length - hops];
    if (trusted) return trusted;
  }
  return "unknown";
};
