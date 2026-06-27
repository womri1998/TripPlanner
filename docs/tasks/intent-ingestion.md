# Saved-intent ingestion

**The strategic wedge.** Turn a user's messy saved content — across platforms — into structured,
reusable, *verified* real-world plans. (External strategic input, 2026-06-27: the strongest moat
isn't "another itinerary builder," it's the **ingestion of messy personal intent + verification
against real places/routes**, which a pure itinerary app can't easily copy.)

This is not a pivot — it names a pattern TripPlanner is already half-built for, and generalizes it.
See [strategy.md](strategy.md) for the positioning reframe and the scope boundary (OQ-6).

**Already shipped (proof the machine exists):** Gmail booking auto-fill (templates + LLM
`extractJson` fallback + matcher → reviewed proposals), event→trip seeding, and clone-a-public-trip
are all "ingest an external signal → verified plan." New sources reuse this exact pipeline:
**extract → verify against Google Places/Routes → structure → user review.**

## Sources roadmap

| Source | Output | Intake mechanism | Status |
|---|---|---|---|
| Booking emails | Trip logistics | Gmail read-only OAuth | ✅ shipped (Gmail auto-fill) |
| Events | Trip seed | Ticketmaster API | ✅ shipped |
| Public trips | Clone-to-draft | In-app | ✅ shipped |
| Social saves (reels/posts) | Places / itinerary candidates | Native share extension + URL paste | T-039 |
| Maps saved/starred places | Weekend / local plan | Google Takeout import + shared-list URL | T-040 |
| Past trips / visited places | Personalized future recs | Internal history | T-041 |
| External group chat | Decisions / unresolved items | Paste / share import | candidate (T-038 port; see [travel-features.md](travel-features.md) T-018) |
| Cooking reels → meal plan | (non-travel) | — | **parked** (OQ-6) |

## T-038 — Saved-intent inbox + `IntentSourcePort`

**P1 · effort: L · owner: agent · status: todo**

The keystone. Generalize the one-off ingest adapters (Gmail, events, clone) into a single pattern:
a typed `IntentSourcePort` (in `packages/core`) that any source implements, feeding a unified
**saved-intent inbox** of normalized "captured items" that route to the right plan type and run
through the existing verification + review pipeline.

- [ ] Define `IntentSourcePort` + a normalized `CapturedItem` model (source, raw payload, extracted
      entities, confidence, suggested plan type) in core.
- [ ] Refactor Gmail/events ingestion to implement the port (no behavior change) as the reference adapters.
- [ ] Build a "saved-intent inbox" UI: review captured items, accept/dismiss, route to a new or
      existing trip/plan, with the same diff-before-apply review as Gmail.
- [ ] Reuse the verification pipeline so every captured place/activity is resolved against Google
      Places (never trust the raw caption/email).
- [ ] Keep the port source-agnostic so social/Maps/history/chat adapters drop in (T-039–T-041).
- [ ] Tests for the port contract, inbox routing, dedup across sources, and review/apply.

Done when adding a new intent source = implementing one port + an adapter, and all sources land in
one reviewable inbox that produces verified plans.

## T-039 — Social saved-content ingestion (reels / posts)

**P1 · effort: XL · owner: mixed · status: todo** (native share extension = needs a custom dev
build + on-device; social ToS/rights review = founder/legal)

The headline new source. Ingest saved restaurant/travel reels (Instagram/TikTok) and posts →
extract candidate places/activities → verify → propose a plan (date night, food crawl, trip).

**Feasibility constraint (design around it):** there is **no official API** to read a user's *saved*
reels/posts. Realistic intake:
1. **Native mobile share extension** — user taps "share to TripPlanner" on a reel (ties to
   [platform.md](platform.md) T-011/T-020 native work and ADR-0002).
2. **URL paste** — paste a public reel/post URL; fetch public metadata (caption, location tag,
   thumbnail), optionally transcribe audio.
3. **Screenshot/OCR** fallback.

- [ ] Implement an `IntentSourcePort` adapter for shared/pasted social content.
- [ ] Extract candidate places/cuisines/activities from caption + location tag + (optional) audio
      transcript via the LLM `extractJson` path; **always** resolve to real places via Google Places.
- [ ] Native share-extension intake on iOS/Android (depends on the native build).
- [ ] Map results to a plan type (food crawl / date night / trip candidate) and into the inbox (T-038).
- [ ] Review social-platform ToS / content-rights and what may be stored vs referenced (ties to
      [compliance.md](compliance.md)).
- [ ] Tests for extraction, place resolution, low-confidence review, and dedup against existing saves.

Done when a user can share a saved reel and get back verified candidate places routed into a plan,
with low-confidence matches flagged for review.

## T-040 — Google Maps saved-places import

**P2 · effort: M · owner: agent · status: todo**

Import a user's saved/starred Maps places and lists → a weekend or local plan.

**Feasibility:** starred/saved places are not in a public Google API. Realistic intake = **Google
Takeout** "Saved Places" export (JSON/CSV) upload, and/or a **shared Maps list URL**.

- [ ] Takeout file import → normalized `CapturedItem`s through the T-038 port.
- [ ] Optional shared-list-URL import.
- [ ] Resolve each to a Google Place ID; cluster by area/day for a weekend/local plan.
- [ ] Land in the saved-intent inbox for review → plan.
- [ ] Tests for parsing Takeout formats, resolution, and clustering.

Done when a user can import their saved Maps places and get a verified, area-clustered plan draft.

## T-041 — History-driven personalization (past trips → future recommendations)

**P2 · effort: M · owner: agent · status: todo**

Close the loop: use the user's own trip history and visited places to personalize future
recommendations — extending the existing taste model, not replacing it.

- [ ] Derive a lightweight taste/affinity signal from past trips, saved/visited places, and
      accept/dismiss decisions in the inbox.
- [ ] Feed it into generation/refinement and into ranking of captured items (favor what fits the user).
- [ ] Keep it explainable ("recommended because you saved/visited …") and overrideable.
- [ ] Respect privacy: derived signals are per-user, deletable with the account
      ([compliance.md](compliance.md) T-026), and never silently shared into group plans.
- [ ] Tests for signal derivation, ranking influence, and deletion.

Done when recommendations measurably reflect the user's own history, with a visible, overrideable
"why."
