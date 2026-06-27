# Infrastructure & ops

Storage, deployment, CI/CD, and observability — what it takes to run for real users on more than
one instance. Provisioning the cloud accounts is a founder task (FOUNDER-TODO H-8).

**Shipped:** a full telemetry/observability layer (`src/telemetry/`) — `api`/`llm`/`external`/
`error` events correlated by request, an approximate LLM cost model, and a `/admin` dashboard
(`withTelemetry`-wrapped routes). It writes per-instance NDJSON, so it inherits the multi-instance
limitation below.

## T-007 — Replace local JSON persistence with deployment-grade storage

**P2 · effort: XL · owner: mixed · status: todo**

The `.tripplanner/data.json` store (plus per-instance telemetry NDJSON and the in-process
rate-limit `Map`) is local/single-instance only and cannot safely back a hosted multi-instance app.

- [ ] Introduce PostgreSQL with migrations and database constraints.
- [ ] Add transactional handling for memberships, role changes, polls, versions, concurrent edits.
- [ ] Move sessions, OAuth state, and rate limiting to shared durable storage.
- [ ] Encrypt Google OAuth, Calendar, and Gmail refresh tokens at rest.
- [ ] Add backup, restore, retention, and account/trip deletion paths (ties to
      [compliance.md](compliance.md) T-026 erasure).
- [ ] Either adopt a mature auth library or complete an independent security review of the custom
      OAuth/session implementation ([security.md](security.md)).
- [ ] Add production deployment and migration documentation.

Done when multiple app instances can safely serve concurrent users.

## T-008 — Clear remaining release-quality warnings

**P2 · effort: S · owner: agent · status: todo**

- [ ] Replace raw `<img>` usage with an optimized image strategy, or document narrowly-scoped
      exceptions where Google attribution/proxy behavior requires it.
- [ ] Remove the `shell: true` child-process deprecation/security warning from
      `scripts/next-onedrive.mjs`.
- [ ] Re-run tests, lint, and build with no unexpected warnings.

Done when tests/lint/build are clean of avoidable warnings.

## Open / parked

- **CI/CD:** wire CI on the `dev` PR flow (T-001) — lint + `vitest run --testTimeout=20000` + build.
  Note `next dev` crashes under OneDrive; verify via build+start (`scripts/next-onedrive.mjs`).
- **Monitoring/alerting:** the `/admin` telemetry dashboard exists; a hosted deploy needs real
  error alerting + uptime monitoring (not yet scoped).
