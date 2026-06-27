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

## The strategic wedge: saved-intent infrastructure

External strategic input (2026-06-27) reframed the strongest wedge: not "another itinerary
builder," but **infrastructure that turns a user's messy saved content into structured, reusable,
verified real-world plans.** TripPlanner is already half-built for this — Gmail booking auto-fill,
event→trip seeding, and clone-a-public-trip are all "ingest an external signal → verified plan."
The move is to *name that pattern, generalize it, and add the highest-leverage missing source:
social saves* (restaurant/travel reels people actually keep).

Why it's defensible: the moat is **ingestion of messy personal intent across platforms +
verification against real places/routes** — far harder for a pure itinerary app to copy than any
single feature. Travel is the first output; the same machine extends to adjacent real-world plans.

Tracked in [intent-ingestion.md](intent-ingestion.md) (T-038–T-041). **Local/everyday plans** (date
night, food crawl, day out) are now in scope as the weekly-use retention play
([travel-features.md](travel-features.md) T-042); non-travel verticals (e.g. meal-planning) remain
parked (OQ-6). Positioning is therefore "verified **real-world plans**," not only "trips."

## T-037 — Define ICP, positioning & differentiation statement

**P1 · effort: S · owner: human · status: todo**

The backlog optimizes for "verified, group-aware AI planning," but the target user and one-line
positioning are not written down. This decision shapes prioritization, growth messaging
([growth.md](growth.md)), and which competitor gaps actually matter.

- [ ] Name the primary ICP (e.g. group leisure trips? multi-stop independent travelers? friend
      groups coordinating?) and the job-to-be-done.
- [ ] Write a one-sentence positioning statement and the 2–3 proof points that back it. Scope is
      now **verified real-world plans** — trips *and* local outings (T-042) — powered by the
      saved-intent wedge; decide how prominently to lead with each.
- [ ] Decide which competitor (Wanderlog vs Lambus) you're displacing first, and why — and whether
      the real competitor is "saved-but-never-acted-on content" rather than another planner.
- [ ] Record the "we will NOT do X" list so scope stays honest (see OQ-6 for the travel boundary).

Done when there's a written ICP + positioning statement the README/landing page and growth plan
can quote verbatim.

## OQ-2 — Public-by-default vs private-by-default trips

Trips are currently **public by default** (a past decision, surfaced here for reconsideration).
That default powers the social feed and discovery, but it collides with the moderation burden in
[safety-content.md](safety-content.md) (T-025) and privacy expectations in
[compliance.md](compliance.md) (T-026): a user may not expect their trip — places, dates, notes —
to be world-readable. Decide whether to flip the default to private with explicit opt-in to
public/social sharing, and what that means for the existing feed and already-public trips.

## OQ-6 — How far does "saved-intent" extend beyond trip planning?

Two scope expansions of very different risk:

- **Local, non-travel outings** (date night, food crawl, weekend, day out) — **DECIDED: adopt.**
  Promoted to [travel-features.md](travel-features.md) T-042 as the weekly-use retention play; still
  "places + routes + a verified real-world plan," reusing the whole stack and made composition-aware
  ([ai-planning.md](ai-planning.md) T-043). Positioning is now "verified real-world plans."
- **Non-travel domains** (cooking reels → meal plan / grocery; other verticals) — **parked.** Shares
  the *ingestion* tech but the output model, data, and competitors (Mealime, Paprika, Samsung Food)
  are entirely different. Keep the architecture open (the `IntentSourcePort`/inbox in T-038 makes it
  a drop-in later) but prove the moat in travel/local first.

Remaining open question = only the non-travel boundary: which adjacent vertical (if any) is the
*second* one, and when — decided post-launch once the travel/local moat is proven.

## Related strategic decisions (housed elsewhere)

- **Saved-intent ingestion** (the wedge) → [intent-ingestion.md](intent-ingestion.md) (T-038–T-041).
- **Pricing model & booking stance** → [monetization.md](monetization.md) (T-024, T-022).
- **Authoritative vs advisory AI** → [ai-planning.md](ai-planning.md) (OQ-3).
- **Minimum age policy** → [compliance.md](compliance.md) (OQ-4).
