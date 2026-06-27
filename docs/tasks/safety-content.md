# Safety & content

Trust-and-safety for both user-generated content and AI suggestions, plus the traveler-safety
surface. Sibling epics: [security.md](security.md) (auth/infra), [compliance.md](compliance.md)
(privacy/legal), [ai-planning.md](ai-planning.md) (safe-LLM, OQ-1/OQ-3).

## T-025 — Content-safety and anti-discrimination guardrails (user content + AI suggestions)

**P1 · effort: M · owner: mixed · status: todo** — hard gate before any public/social launch.
**Value:** 5/5 (risk reduction) · **Complexity:** 3/5

Neither users nor the AI may produce/surface content that discriminates against or targets people
by protected/sensitive characteristics — age, disability/limitations, nationality/ethnicity, race,
religion, gender/sexual orientation, etc. — or that is otherwise harmful (harassment, hateful,
sexually explicit, illegal-activity facilitation). Covers **two surfaces**:

- **User-generated:** bios, trip titles/notes, public trips, social feed, planned chat/comments
  ([travel-features.md](travel-features.md) T-018).
- **AI suggestions:** planner output, consult/refine replies, narration, repair proposals.

The hard part is precision: legitimate accessibility/age/dietary **preferences**
(wheelchair-accessible, kid-friendly, step-free, halal/kosher, senior-paced) must keep working,
while discriminatory **exclusion/targeting** of people is blocked. False positives harm exactly the
travelers you want to serve.

- [ ] Write a content policy: prohibited categories + the protected/sensitive attributes covered.
- [ ] Maintain an allowlist of legitimate travel preferences that must always pass.
- [ ] Add server-side moderation on user content **before** it becomes public/shared.
- [ ] Add AI-output guardrails: system-prompt policy **plus** an independent post-generation safety
      check, so the planner never excludes/targets people by protected attributes nor recommends
      unsafe/illegal activities.
- [ ] Add report/flag, takedown, and block/mute flows for social/public surfaces (ties to T-018).
- [ ] Log and rate-limit violations; never store flagged content where it can surface publicly.
- [ ] Make rejection messaging clear so legitimate needs are never wrongly blocked.
- [ ] Tests: discriminatory input blocked, legitimate preferences pass, AI refuses targeting/
      exclusion, ordinary content unaffected.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Moderation engine | Hard-coded rules | Model/classifier | Layer both: small auditable rules + a classifier for nuance. |
| Enforcement point | Block at write time | Allow then review | Block clear violations at write for public surfaces; queue borderline. |
| AI guardrail | Prompt-only | Prompt + independent check | Prompt + independent check; never self-police. |
| Attribute scope | Minimal legal list | Broad sensitive list | Broad list + the legitimate-preference allowlist to avoid false positives. |

Done when users cannot publish discriminatory/harmful content to shared surfaces, the AI cannot
produce targeting/exclusion, legitimate accessibility/age/dietary preferences still work, and
violations are testable and logged.

## T-031 — Traveler-safety surface and AI-advice disclaimers

**P2 · effort: M · owner: mixed · status: todo** (the disclaimer/liability portion is higher urgency)

A planner that speaks to visas, borders, health, and neighborhoods carries safety/liability
exposure; there's no safety surface and no disclaimers today. Ties to OQ-1 and OQ-3
([ai-planning.md](ai-planning.md)).

- [ ] Add clear disclaimers that AI output is not authoritative for visa, border, legal, medical,
      or safety decisions, pointing to official sources.
- [ ] Optionally surface a destination-safety panel: government advisories, emergency numbers by
      country, basic health/vaccination/visa pointers from authoritative feeds.
- [ ] Never let the LLM be the final authority on safety/legality (extends T-023's "deterministic
      certifies, LLM explains"; see OQ-3).
- [ ] Let users report unsafe or wrong AI suggestions.
- [ ] Tests: disclaimers render on advice-bearing surfaces; any safety data shown is sourced + dated.

Done when AI travel advice carries appropriate disclaimers and, optionally, travelers can see
sourced safety/advisory info for their destination.

## OQ-4 (cross-reference)

Minimum-age / age-gating policy lives in [compliance.md](compliance.md) but is also a content-policy
input here (age as a protected attribute).
