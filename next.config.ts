import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Content-Security-Policy.
 *
 * A nonce-based policy was ruled out: the app is statically prerendered, so Next
 * can't stamp a per-request nonce onto its inline hydration scripts (verified —
 * the rendered HTML has script tags with no nonce). A nonce/strict-dynamic
 * policy would therefore block Next's own scripts. Instead this uses a
 * host-allowlist policy with 'unsafe-inline' for the inline hydration scripts
 * (Next's chunked scripts are same-origin, covered by 'self'); the Google Maps
 * SDK and its tiles/fonts are allowlisted explicitly.
 *
 * Rollout: ships in Report-Only mode by default and is switched to enforcing
 * with CSP_ENFORCE=true, after confirming in a real browser (with a Maps key)
 * that the map and pages load with no unexpected CSP violations.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://maps.googleapis.com https://maps.gstatic.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.googleusercontent.com",
  "connect-src 'self' https://*.googleapis.com https://*.gstatic.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "worker-src 'self' blob:",
  "frame-src 'self' https://*.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ");

const cspHeaderName = process.env.CSP_ENFORCE === "true"
  ? "Content-Security-Policy"
  : "Content-Security-Policy-Report-Only";

/** Baseline security response headers applied to every route. */
const securityHeaders = [
  { key: cspHeaderName, value: contentSecurityPolicy },
  // Clickjacking: the app is never meant to be embedded in a frame. Always
  // enforced (covers the window while the CSP above is still report-only).
  { key: "X-Frame-Options", value: "DENY" },
  // Stop MIME sniffing and trim referrer leakage to other origins.
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Disable powerful features the app never uses. geolocation IS used (the
  // live-progress map), so it stays allowed for same-origin.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), payment=(), usb=(), geolocation=(self)" },
  // HSTS only over HTTPS in production; browsers ignore it on http://localhost,
  // but gating it avoids pinning a local https dev setup by accident.
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : [])
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  }
};

export default nextConfig;
