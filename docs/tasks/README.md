# TripPlanner backlog

The backlog is split into **one Markdown file per epic** (a coherent work stream). This file is
the index — the human entry point and the map an agent reads first. Detailed tasks live in the
epic files.

- **Founder-only actions** (keys, accounts, billing, legal, device testing): [../../FOUNDER-TODO.md](../../FOUNDER-TODO.md)
- **Setup / API keys reference**: [foundations.md](foundations.md)

## How to use this

- **Stable IDs.** Tasks are `T-001…` (work), `OQ-…` (open questions), `H-…` (founder-only).
  IDs never change or get reused, so cross-references survive moves between files.
- **One task = one `###` header + a meta line.** Meta schema:
  `**P? · effort: S/M/L/XL · owner: agent|human|mixed · status: todo|in-progress|done**`
  - effort: **S** <1d · **M** a few days · **L** ~1–2 wks · **XL** multi-week.
  - owner: **agent** = a coding agent can do it · **human** = only you (see FOUNDER-TODO) ·
    **mixed** = agent implements, you must unblock/decide.
- **Edit in place.** Check boxes, flip `status:`, add sub-tasks. Keep the meta line current.
- **Don't renumber.** New work takes the next free `T-###`.

## Current state (2026-06-27)

- Branch `mobile/website-migration`; working tree dirty with mobile/map edits (see T-001).
- `npx vitest run --testTimeout=20000` → 241 passed, 1 skipped; `lint`/`build` pass with known
  warnings. Default `npm test` trips a 5s timeout on two auth tests (config issue, not a bug).
- `.env.local` absent → no real Google/LLM/OAuth/Gmail/Calendar/Ticketmaster locally yet (T-002).
- Shipped: the full web product (multi-page studio, events/busyness, social feed, Gmail/Calendar,
  weather, versioning/proposals, cost estimates), the security audit remediation, the shared
  `packages/core` + capability ports, and the mobile app's API-shaped feature parity. Remaining
  mobile gap = the two native surfaces (maps, photos).

## Epics

| Epic | Theme | Open IDs | Focus |
|---|---|---|---|
| [strategy.md](strategy.md) | Vision, positioning, competitive lens, the saved-intent wedge | T-037, OQ-2, OQ-6 | P1 |
| [intent-ingestion.md](intent-ingestion.md) | **The wedge:** saved content → verified plans | T-038–T-041 | P1 |
| [foundations.md](foundations.md) | Preserve the work, env/keys setup | T-001, T-002 | **P0** |
| [testing.md](testing.md) | Acceptance & regression coverage | T-003–T-006 | P1 |
| [infrastructure.md](infrastructure.md) | Storage, deploy, CI, observability | T-007, T-008 | P2 |
| [platform.md](platform.md) | Cross-platform core, mobile, in-car/nav, release | T-009–T-011, T-029 | P2–P3 |
| [travel-features.md](travel-features.md) | Traveler-facing feature gaps + local/everyday plans | T-012–T-020, T-042 | P1–P2 |
| [ai-planning.md](ai-planning.md) | Verified-AI edge, group composition, connector, safe LLM | T-021, T-023, T-043, OQ-1, OQ-3 | P1 |
| [monetization.md](monetization.md) | Pricing, tiers, booking/deals | T-022, T-024 | P2 |
| [safety-content.md](safety-content.md) | Content moderation, anti-discrimination, traveler safety | T-025, T-031 | P1 |
| [security.md](security.md) | Auth, tokens, audit follow-ups | T-028 | P1 |
| [compliance.md](compliance.md) | Privacy, data rights, Google verification | T-026, T-027, OQ-4, OQ-5 | P1 |
| [ux.md](ux.md) | i18n/localization, a11y, design polish | T-030 | P2 |
| [growth.md](growth.md) | Marketing, GTM, virality, analytics | T-032–T-036 | P2–P3 |

## Priority key

**P0** unblock real use · **P1** before public launch / core promise · **P2** before hosted
multi-user / broad ship · **P3** new surfaces · **P4** strategic bets.

## Out of scope / already answered

API pricing/free-usage questions (no repo work); the unrelated personalized-pet request (not part
of TripPlanner); initial branch cleanup and `main`/`dev` creation (done). Core provider
abstractions, accounts/collaboration, and the deterministic constraint pipeline are shipped — see
each epic's **Shipped** note for what exists today.
