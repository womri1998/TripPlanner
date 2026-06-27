# Growth

Marketing, go-to-market, virality, and product analytics. Currently a near-total gap in the
backlog. Most of this is gated by [strategy.md](strategy.md) T-037 (you can't market without a
positioning statement) and by having something publicly usable ([compliance.md](compliance.md),
[infrastructure.md](infrastructure.md)). Seeded with the concrete first tasks; expand as launch
nears.

## T-032 — Pre-launch landing page + waitlist

**P2 · effort: M · owner: mixed · status: todo**

A public marketing page that states the positioning, shows the verified-AI/group-planning edge,
and captures interest before full launch.

- [ ] One-page site: positioning (from T-037), 3 proof points, a short demo/screenshots, email
      waitlist capture.
- [ ] Decide hosting (same app vs a separate static site) and connect the waitlist store.
- [ ] Add basic SEO meta + Open Graph cards for shareability.
- [ ] Privacy-compliant email capture (consent + unsubscribe — ties to [compliance.md](compliance.md)).

Done when a stranger can land on a URL, understand what TripPlanner is, and join a waitlist.

## T-033 — Launch plan & channels (Product Hunt, communities, ASO)

**P2 · effort: M · owner: human · status: todo**

- [ ] Pick launch channels: Product Hunt, relevant subreddits (r/travel, r/solotravel,
      group-trip communities), travel Discords/FB groups, Hacker News if it fits.
- [ ] Draft launch assets: tagline, demo video/GIF, screenshots, FAQ.
- [ ] App Store Optimization (ASO): keywords, title/subtitle, screenshots — coordinate with the
      store submission in [platform.md](platform.md) T-029.
- [ ] Sequence the launch relative to the Google verification lead time (FOUNDER-TODO H-10).

Done when there's a dated launch checklist with channel-specific assets ready.

## T-034 — Virality & referral loops

**P3 · effort: M · owner: agent · status: todo**

The social graph (follow, public trips, clone-to-draft) is already a built-in growth surface;
make it pull its weight.

- [ ] Shareable public trip pages with rich OG previews (a shared itinerary is an ad).
- [ ] "Clone this trip" and "invite a tripmate" as first-class, low-friction entry points for
      non-users (sign-up-on-action).
- [ ] Optional referral incentive once pricing exists ([monetization.md](monetization.md) T-024).
- [ ] Measure invite→signup and clone→signup conversion (T-036).

Done when an existing user sharing or inviting reliably creates a low-friction path to a new account.

## T-035 — Content & SEO (destination / travel-guide content)

**P3 · effort: L · owner: mixed · status: todo**

Wanderlog's guide content is an organic-acquisition moat. Decide whether TripPlanner competes on
content, and if so, how to generate it without diluting the verified-data promise.

- [ ] Decide: programmatic destination pages (from verified place data) vs editorial guides vs none.
- [ ] If programmatic, generate indexable destination/itinerary pages backed by real place data
      (not hallucinated) — reuse the verification pipeline.
- [ ] Sitemap, structured data, and canonical handling for public trips/pages.
- [ ] Guard against thin/duplicate content penalties.

Done when there's a decision and, if pursued, a repeatable pipeline for indexable, verified
destination content.

## T-036 — Product analytics & activation metrics

**P2 · effort: M · owner: agent · status: todo**

Distinct from the ops telemetry in [infrastructure.md](infrastructure.md) (cost/errors): this is
*product* measurement — who activates, what retains.

- [ ] Define the north-star metric and the activation event (e.g. "generated + saved a verified
      trip," "invited a tripmate").
- [ ] Instrument signup → first plan → save → share/invite funnels and basic retention.
- [ ] Pick a privacy-respecting analytics approach (self-host vs vendor) consistent with
      [compliance.md](compliance.md) and the consent model.
- [ ] Dashboard the funnel; review against the ICP assumptions (T-037).

Done when you can see activation and retention for new users and tie drop-off to specific steps.
