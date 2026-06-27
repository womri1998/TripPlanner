# Privacy, compliance & legal

Data-rights, consent, and the external review gates that stand between the working build and a
public launch. Sibling epics: [security.md](security.md) (app security),
[safety-content.md](safety-content.md) (content/AI safety).

## T-026 — Privacy, consent, and data-rights compliance (GDPR / CCPA / COPPA)

**P1 · effort: L · owner: mixed · status: todo** — hard gate before any public launch.
**Value:** 5/5 (risk reduction) · **Complexity:** 4/5

The app holds accounts, Gmail content, calendar data, location, geotagged photos, and per-user/
per-country telemetry, but has **no** privacy policy, ToS, consent capture, data export/erasure,
retention policy, or age gate (confirmed absent in the codebase).

- [ ] Publish a privacy policy and ToS (also a prerequisite for T-027 and app-store review T-029).
- [ ] Capture consent at signup + granular consent for Gmail/Calendar/location/photo data use.
- [ ] Implement data export and account/trip erasure spanning OAuth tokens, photos, telemetry, the
      social graph, and cached third-party data (ties to [infrastructure.md](infrastructure.md) T-007).
- [ ] Define/enforce data-retention windows, especially for telemetry recording user + country.
- [ ] Add an age gate / minimum-age declaration (see OQ-4).
- [ ] Add a cookie/consent notice if any non-essential cookies/analytics are introduced (T-036).
- [ ] Maintain a record of processing + a third-party sub-processor list (see OQ-5).
- [ ] Tests asserting erasure removes all user data across every store and exports exclude others'
      private data.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Compliance scope | EU GDPR only | GDPR + CCPA + COPPA from the start | Build the general data-rights machinery once; it satisfies most regimes. |
| Age handling | Block under-minimum | Age-gate with parental consent | Block under-minimum for v1; parental-consent flows are heavy — defer. |
| Telemetry PII | Keep user/country indefinitely | Anonymize/aggregate past a window | Add a retention window; drop/aggregate identifiers past it. |

Done when a user can see, export, and delete their data, the app declares a minimum age, and
Gmail/Calendar/photo data use is consented and documented.

## T-027 — Google API production verification (restricted scopes, CASA, Maps ToS)

**P1 · effort: M · owner: human · status: todo** (mostly process + weeks–months of elapsed time +
possible assessment cost; FOUNDER-TODO H-10)

`gmail.readonly` and Calendar are restricted/sensitive scopes that work only for OAuth test users
today.

- [ ] Complete the production OAuth consent screen: branding, scope justifications, domain
      verification, homepage + privacy-policy URLs (from T-026).
- [ ] Submit for OAuth app verification (restricted `gmail.readonly` + sensitive Calendar).
- [ ] Budget for and complete the annual CASA security assessment; track cost + renewal.
- [ ] Review Google Maps Platform Terms on caching/retention of Place data and whether route
      geometry may be stored offline or exported — gates T-012 (offline) and T-017 (GPX/KML export).
- [ ] Confirm separate, domain-restricted production keys + OAuth client.
- [ ] Document verification status and renewal cadence.

Done when non-test users can connect Gmail/Calendar in production, and offline/export features have
a compliant stance on caching Google-derived data.

## OQ-4 — Minimum-age and age-gating policy

What is the minimum user age and how is it enforced? COPPA (<13 US) and GDPR-K (<16,
member-state-dependent EU) impose real obligations. Feeds the age gate in T-026, content policy in
[safety-content.md](safety-content.md) (T-025), and app-store age ratings (T-029). Decide the
minimum age, any parental-consent path, and how age is collected/verified.

## OQ-5 — Third-party data-sharing / sub-processor map

Which third parties receive user data, and is it disclosed? Today data flows to Google
(Places/Routes/Maps, OAuth, Gmail, Calendar), the LLM provider (OpenAI or Gemini — trip text, and
Gmail content during extraction), Ticketmaster (event queries), and Open-Meteo (coordinates).
Decide the disclosed sub-processor list, what is sent to each — especially LLM prompts carrying
Gmail/booking content (ties to [ai-planning.md](ai-planning.md) OQ-1) — and document it for T-026.
