# Monetization

Pricing model and booking/deals strategy. T-024 is the coherent home for the "tier"/"quota"/
"billing owner" assumptions scattered across other epics; the pricing *decision* is a founder call
(FOUNDER-TODO H-6) that gates real implementation.

## T-024 — Pricing, subscription tiers, and monetization model

**P2 · effort: M · owner: mixed · status: todo** (the decision gates tier/quota work in T-007,
T-012, T-017, T-020, T-022)

**Competitive source:** Wanderlog (Free vs Pro) and Lambus (Free vs PRO) gate offline access,
exports, and advanced features behind a subscription. Storage- and AI-heavy features carry real
per-user cost. **Value:** 4/5 · **Complexity:** 3/5

Features already assume tiers, a billing owner, quotas, and "paid" behavior — offline
([travel-features.md](travel-features.md) T-012), PRO-style exports (T-017), photo quota (T-020),
deployment storage ([infrastructure.md](infrastructure.md) T-007), deals (T-022). Marginal cost
comes from LLM, Google, Gmail/Calendar, weather/events, and blob storage, so pricing is also cost
control.

- [ ] Decide the model: free-only, freemium, or multi-tier (free / Pro / Team).
- [ ] Map every cost-bearing feature to a tier: AI generations/refinements per period, real Google
      data, Gmail/Calendar sync, weather/events refresh, offline trips, exports, document/photo
      storage, group size, active trips.
- [ ] Define usable-but-bounded free-tier limits (generations/month, trips, storage GB, members).
- [ ] Define who pays for shared resources (align with T-020 owner-pays + per-trip caps).
- [ ] Add usage metering on the existing telemetry cost model.
- [ ] Add a single `plan`/`entitlements` capability enforced **server-side**, not just in the UI.
- [ ] Decide the billing provider (Stripe) and whether to defer payments until hosted storage (T-007).
- [ ] Add graceful over-limit behavior: clear messaging, soft caps, no silent data loss.
- [ ] Add tests for entitlement enforcement, quota accounting, downgrade/expiry.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Model shape | Free-only for now | Freemium / multi-tier | Decide the tier map now even if payments are deferred, so features stop assuming contradictory "paid" semantics. |
| Free-tier limits | Generous, cost later | Bounded from day one | Bounded; AI + Google + storage costs are real per-user. |
| Enforcement | UI gating | Server-side entitlements | Server-side; UI gating is bypassable via the bearer API. |
| Shared-resource billing | Each member pays | Owner pays, with caps | Owner-pays + per-trip caps + visible quota (matches T-020). |
| Payments timing | Build billing now | Defer until T-007 | Model entitlements now; integrate a provider after hosted storage. |

Done when there's a documented pricing model, every cost-bearing feature maps to a tier with
server-enforced entitlements, and free-tier limits are defined and metered.

## T-022 — Booking / deals strategy

**P4 · effort: M · owner: mixed · status: todo**

**Competitive source:** Wanderlog and Lambus both expose booking/deal surfaces. Booking
monetization can dilute the core product and add compliance overhead — treat it as a strategy
decision, not an automatic feature.

- [ ] Decide whether TripPlanner is neutral planning software, an affiliate booking funnel, or hybrid.
- [ ] If hybrid, start with deep links/affiliate disclosure for lodging, flights, rentals, events, insurance.
- [ ] Keep booking suggestions separate from verified itinerary facts and user-paid records.
- [ ] Add clear disclosure when a link is sponsored/monetized.
- [ ] Do not store payment details.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Product stance | Stay neutral, no deals | Affiliate/deal recommendations | Stay neutral until core planning/offline/docs/expenses are solid. |
| Revenue | Subscriptions/storage tiers | Affiliate commissions | Prefer subscriptions first (T-024); affiliate can bias trust. |
| UX | Deals embedded in itinerary | Separate suggestions panel | Separate panel if added. |

Done when there's a documented decision to defer booking monetization or to implement it with
clear disclosure and no trust-eroding behavior.
