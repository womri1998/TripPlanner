# AI & planning

The verified-AI edge (the core differentiator), the external-assistant connector, and the safe-LLM
policy. Related: [safety-content.md](safety-content.md) (content guardrails),
[strategy.md](strategy.md) (positioning).

**Shipped:** the verified planning pipeline — LLM generation + Google Places/Routes verification +
deterministic constraint engine + a single repair pass; consult/refine/regenerate; group-aware
generation; weather escalation; Gmail/Calendar/events integration. The differentiator exists; T-023
is about making it *obvious and testable*.

## T-023 — Productize the verified-AI edge

**P1 · effort: L · owner: agent · status: todo**

Not a new surface — making the core promise obvious, testable, and hard for generic AI planners to
match. **Value:** 5/5 · **Complexity:** 4/5

- [ ] Add a visible verification report per plan: places resolved, routes resolved, warnings,
      estimates, weather risks, group constraints, unresolved items.
- [ ] Add confidence/status badges per activity: verified, estimated, needs review, unavailable,
      user-entered.
- [ ] Add a "why this is in the plan" explanation tied to traveler/group preferences.
- [ ] Add a single repair center for unresolved places, infeasible days, weather conflicts, booking
      disruptions.
- [ ] Acceptance tests that a plan never silently downgrades to mock data in real mode.
- [ ] README/product copy separating creative AI suggestions from verified facts.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Explanation depth | Badges only | Detailed report | Both: badges in flow, report as inspectable detail. |
| Repair UX | Scatter warnings | Central repair queue | Central queue; travelers need one place to decide. |
| AI confidence | LLM self-rates | Derive from deterministic results | Deterministic statuses; LLM explains but doesn't certify. |

Done when a user can see exactly which parts of a plan are verified/estimated/user-entered/needs-
review and repair the weak points from one place.

## T-043 — Group-composition-aware planning & subgroup divergence

**P1 · effort: L · owner: agent · status: todo**

Group-aware planning today merges members' individual preferences into one flat plan. This extends
it to reason about the *shape* of the group and to let an itinerary intelligently **split and
reconverge** when that genuinely improves it — a core differentiator generic planners can't match.

- [ ] Capture/derive group composition: solo, couple, family (with children + ages), friends, and
      **mixed groups with subgroups** (e.g. two couples, or two families travelling together).
- [ ] Bias recommendations by composition: couples → room for romantic dinners/evenings; families →
      kid-friendly attractions, nap/meal timing, stroller/accessibility, shorter legs; friends →
      nightlife/social; mixed → shared anchors + subgroup-specific moments.
- [ ] Model **subgroups** as first-class: a member belongs to a subgroup; the planner may schedule
      parallel tracks for part of a day (e.g. two couples diverge for separate romantic dinners) and
      **reconverge** for shared anchors — only when it raises the plan's fit/satisfaction vs the
      added logistics cost.
- [ ] Extend the constraint engine + routing to handle parallel tracks (each subgroup's route,
      timing, budget) and reconvergence points without false overnight/gap warnings.
- [ ] Surface divergence as a reviewable proposal ("Day 2 evening: couples split — why"), never a
      silent split; respect the per-member/per-subgroup preferences already stored.
- [ ] Apply the same logic to local/everyday plans ([travel-features.md](travel-features.md) T-042)
      — a couple's date night vs a family day out.
- [ ] Tests: composition detection, preference biasing per type, subgroup parallel scheduling,
      reconvergence, and "diverge only when it improves the plan."

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Composition input | Ask explicitly at creation | Infer from members | Ask (couple/family/friends/mixed selector) + per-trip override; inference is unreliable. |
| Subgroup divergence | Always one shared plan | Allow parallel tracks + reconverge | Allow, but propose-and-review and only when it raises the plan's score. |
| Default posture | Maximize togetherness | Optimize per-subgroup | Default together; diverge only where it clearly helps (e.g. evenings). |

Done when the planner adapts to couple/family/friends/mixed composition, and a group with subgroups
gets an itinerary that shares anchors but lets subgroups diverge and reconverge when it improves the
trip — all reviewable.

## T-021 — External AI connector / assistant distribution

**P3 · effort: M · owner: agent · status: todo**

**Competitive source:** Lambus has an AI Connector for ChatGPT/Claude/Gemini workflows.
TripPlanner's AI is in-app — better for verification, weaker for distribution.

- [ ] Define a minimal external-assistant API: create draft, read trip summary, suggest refinement,
      return a reviewable diff.
- [ ] Require explicit user authorization and scoped tokens for external agents.
- [ ] Import assistant-generated requests while preserving TripPlanner's verification pipeline.
- [ ] Audit logs for external-agent actions.
- [ ] Docs for safe external-agent use without exposing Google/Gmail/Calendar tokens.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Integration shape | Public API for any agent | First-party connector/export | Start first-party import/export + scoped API; avoid a broad public API until auth/storage hardened. |
| Write access | Agents can edit trips | Agents only propose diffs | Propose diffs only. |
| Data access | Full trip context | Minimal per request | Minimal context + explicit scopes. |

Done when a user can move a trip idea from an external assistant into TripPlanner and still get
verified places, routes, constraints, and reviewable changes.

## OQ-1 — Safe LLM usage (broader and less hard-coded than T-025)

Defines *how* we use the LLM safely system-wide — risks a fixed prohibited-terms list can't solve.
Related: T-025, T-023, T-021.

- **Prompt injection / jailbreaks:** untrusted text (user input, Gmail/Calendar, place/event,
  social) flows into prompts. How do we isolate untrusted content from instructions?
- **Unsafe-but-confident output:** unsafe areas, closed/illegal activities, wrong medical/visa/
  border guidance, invented places. Where is verification required vs a disclaimer?
- **Don't over-trust the model:** extend T-023's "deterministic certifies, LLM explains" everywhere
  — the LLM is never the final authority on safety, legality, cost, or eligibility.
- **PII / token exposure:** Gmail/Calendar content + tokens must never leak into prompts, logs,
  telemetry, or external-agent context (OQ-5).
- **Bias beyond the list:** subtle recommendation bias keyword rules won't catch.
- **Provider/model safety config:** which model, what safety settings, refusal handling, monitoring.
- **Auditability:** can we reconstruct *why* the AI produced an output, for incident response?

Goal: agree a safe-LLM-usage policy (trust boundaries, untrusted-content handling, output
verification, logging/auditing) that T-025 and the planner follow — not ad-hoc prompt text.

## OQ-3 — Authoritative vs advisory AI output

A sharper, product-facing version of OQ-1: define exactly which AI outputs **must** be backed by a
deterministic/verified source (places, routes, costs, opening hours, eligibility) versus which may
be advisory with a disclaimer (creative suggestions, descriptions, tips). This line is the contract
that the verification report (T-023), safety disclaimers
([safety-content.md](safety-content.md) T-031), and content guardrails (T-025) all depend on.
