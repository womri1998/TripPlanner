import { timingSafeEqual } from "node:crypto";
import { getSessionUser } from "../auth/session";

/**
 * Authorize a maintainer for the admin telemetry endpoints. Access is granted if
 * EITHER of the following holds:
 *
 *  1. `ADMIN_API_TOKEN` is set and the request supplies it via the
 *     `x-admin-token` header. Header only — never a query param, which would
 *     leak the secret into access logs, browser history, and `Referer` headers.
 *  2. `ADMIN_EMAILS` (comma-separated) is set and the signed-in user's email is
 *     in the list.
 *
 * If neither mechanism is configured the dashboard is locked (503) — it fails
 * CLOSED. (It previously granted access on any non-production build, silently
 * exposing all telemetry — emails, IPs, stack traces — on any deploy where
 * `NODE_ENV` wasn't exactly "production".) Otherwise it throws a 401/403 shaped
 * for {@link apiErrorResponse}.
 */

const constantTimeEquals = (a: string, b: string): boolean => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

const adminEmails = (): string[] =>
  (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

/** True when at least one admin mechanism is explicitly configured. */
export const isAdminConfigured = (): boolean =>
  Boolean(process.env.ADMIN_API_TOKEN || process.env.ADMIN_EMAILS);

export const requireAdmin = async (request: Request): Promise<void> => {
  const token = process.env.ADMIN_API_TOKEN;
  if (token) {
    // Header only — a query-string token leaks into logs / history / Referer.
    const provided = request.headers.get("x-admin-token");
    if (provided && constantTimeEquals(provided, token)) return;
  }

  const emails = adminEmails();
  const user = await getSessionUser(request).catch(() => null);
  if (emails.length && user && emails.includes(user.email.toLowerCase())) return;

  // Fail closed: with no admin mechanism configured the dashboard is disabled,
  // never opened (the previous non-production auto-open was the vulnerability).
  if (!isAdminConfigured()) {
    throw Object.assign(new Error("Admin telemetry is disabled: set ADMIN_API_TOKEN or ADMIN_EMAILS to enable it."), {
      status: 503,
      code: "ADMIN_NOT_CONFIGURED"
    });
  }

  throw Object.assign(new Error("Administrator access required."), {
    status: user ? 403 : 401,
    code: "ADMIN_REQUIRED"
  });
};
