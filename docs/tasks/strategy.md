# Strategy

Why we build what we build: positioning against competitors, the intended edge, and the
high-level product bets. Implementation tasks live in the other epics; this file holds the
reasoning and the strategic decisions that steer them.

## Competitive product lens

Wanderlog Pro is strongest at polished itinerary/maps, route optimization, offline mobile access,
reservation import, budgets, and travel-guide content. Lambus is strongest at group trip
operations: documents, expenses, chat/push, offline trip access, flight/weather updates, packing
lists, PRO exports, and its AI connector.

**TripPlanner's intended edge:**

1. **Verified AI planning** — LLM creativity plus Google Places/Routes verification, deterministic
   constraint checks, and one repair pass. (See [ai-planning.md](ai-planning.md) T-023.)
2. **Group-aware planning** — member preferences, polls, proposals, versions, and regeneration
   that actually uses the group's profile.
3. **Reviewable automation** — Gmail, Calendar, weather, events, and future flight updates make
   changes only with clear review or reversible versioning.
4. **Trip-memory automation** — hierarchical, auto-labeled shared photos that attach to
   trip/day/segment/activity, not flat albums. (See [travel-features.md](travel-features.md) T-020.)

**Competitor gaps to close before claiming a serious product:** offline trip access, flight
disruption handling, a document vault, route optimization, practical expense settlement/export,
and mobile-native maps/photos — all tracked in [travel-features.md](travel-features.md).

## T-037 — Define ICP, positioning & differentiation statement

**P1 · effort: S · owner: human · status: todo**

The backlog optimizes for "verified, group-aware AI planning," but the target user and one-line
positioning are not written down. This decision shapes prioritization, growth messaging
([growth.md](growth.md)), and which competitor gaps actually matter.

- [ ] Name the primary ICP (e.g. group leisure trips? multi-stop independent travelers? friend
      groups coordinating?) and the job-to-be-done.
- [ ] Write a one-sentence positioning statement and the 2–3 proof points that back it.
- [ ] Decide which competitor (Wanderlog vs Lambus) you're displacing first, and why.
- [ ] Record the "we will NOT do X" list so scope stays honest.

Done when there's a written ICP + positioning statement the README/landing page and growth plan
can quote verbatim.

## OQ-2 — Public-by-default vs private-by-default trips

Trips are currently **public by default** (a past decision, surfaced here for reconsideration).
That default powers the social feed and discovery, but it collides with the moderation burden in
[safety-content.md](safety-content.md) (T-025) and privacy expectations in
[compliance.md](compliance.md) (T-026): a user may not expect their trip — places, dates, notes —
to be world-readable. Decide whether to flip the default to private with explicit opt-in to
public/social sharing, and what that means for the existing feed and already-public trips.

## Related strategic decisions (housed elsewhere)

- **Pricing model & booking stance** → [monetization.md](monetization.md) (T-024, T-022).
- **Authoritative vs advisory AI** → [ai-planning.md](ai-planning.md) (OQ-3).
- **Minimum age policy** → [compliance.md](compliance.md) (OQ-4).
