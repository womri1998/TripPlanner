# Security

Authentication, token handling, and application security. Sibling epics:
[compliance.md](compliance.md) (privacy/legal/data-rights), [safety-content.md](safety-content.md)
(content/AI safety).

**Shipped — 2026-06-22 audit remediation (findings #1–9 + hardening all addressed):** auth +
throttling on expensive LLM/paid endpoints (`guardExpensiveRequest` + `requireSameOrigin`); Next
upgraded off vulnerable versions (`npm audit` clean); Gmail/Calendar OAuth tokens AES-256-GCM
encrypted at rest (`TRIPPLANNER_ENCRYPTION_KEY`, fails closed in prod); IP-spoof-resistant
rate-limit (`TRUSTED_PROXY_HOPS`) + per-account login floor; shared open-redirect guard;
header-only admin gate that fails closed; login timing-enumeration fix (constant single scrypt);
full security headers + content CSP (host-allowlist, Report-Only by default); same-origin CSRF
guard; 5xx error-text genericized; scrypt cost raised to 2^15; invite-join throttle.

## T-028 — Account and token security completeness

**P1 · effort: M · owner: agent · status: todo**

Basic auth flows are missing (confirmed: no password-reset or email-verification path exists), the
mobile bearer token has no lifecycle, and three audit follow-ups were parked only in session notes.

- [ ] Add email verification at signup and a password-reset flow (email-based, rate-limited,
      single-use, expiring tokens).
- [ ] Add optional MFA/2FA.
- [ ] Define the mobile bearer-token lifecycle — expiry, refresh, server-side revocation
      (logout-everywhere / lost device). Today it's a long-lived phone-issued session token with no
      revocation (T-009 noted "OAuth device/PKCE still open").
- [ ] Resolve the parked audit follow-ups: flip CSP from Report-Only to enforce after
      browser-verifying the map (`CSP_ENFORCE=true`); evaluate a nonce-based CSP (needs app-wide
      dynamic rendering); add scrypt upgrade-on-login for legacy hashes.
- [ ] Tests for reset-token expiry/reuse, verification gating, and token revocation.

Done when users can verify email, reset a password, optionally enable MFA, a lost device's token
can be revoked, and the parked CSP/scrypt items are resolved or explicitly accepted.

## Open / parked

- **Rate limiter is in-process** (`Map`, per-instance, resets on restart) — needs a shared durable
  store for multi-instance ([infrastructure.md](infrastructure.md) T-007).
- **Custom OAuth/session implementation** — adopt a mature auth library or commission an
  independent review before hosted launch (T-007 lists this too).
