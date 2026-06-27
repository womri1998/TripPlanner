# Founder TODO — tasks only you can do

Companion to [TASKS.md](TASKS.md). These are the items a coding agent **cannot** finish alone:
account / billing / API-key creation, business & legal decisions, payments, external review
gates, and physical-device testing. Everything else in TASKS.md the agents can implement once
these unblock them.

**Effort** = your active hands-on time. Some cheap items are gated by external **wait** time
(identity checks, verification) or recurring **cost** — flagged where it matters.

Legend: 🔑 keys/accounts · 🧭 decision · 💳 payment/billing · 📱 device · ⚖️ legal · 🛂 external review

---

## Now — unblocks all real & local QA (do first)

| # | Task | Why it needs you | Effort | Unblocks |
|---|---|---|---|---|
| H-1 | 🔑💳 Google Cloud project + billing; enable **Places API (New) + Routes + Maps JavaScript**; create one **restricted server** key and one **referrer-restricted browser** key | Only you can own the GCP account and accept billing | ~1h | Real places/routes/map (T-002) |
| H-2 | 🔑 OAuth **Web client** + consent screen: add localhost redirect URIs + dev test users; create iOS/Android client IDs for mobile | Requires your Google account ownership | ~1h | Google sign-in, Gmail, Calendar |
| H-3 | 🔑💳 **OpenAI or Gemini** API key + billing; pick a model | Your account / billing | ~30m | Real AI planning |
| H-4 | 🔑 Free **Ticketmaster** API key | Your signup | ~15m | Events rail |
| H-5 | 📱 Fill `.env.local` from the above, run the app, do one real generation + Google login to confirm | Runs on your machine with your keys | ~30m | Verifies T-002 |

Reference: the **Manual setup & API keys** section in TASKS.md lists every variable.

## Soon — before any public or hosted launch

| # | Task | Why it needs you | Effort | Unblocks |
|---|---|---|---|---|
| H-6 | 🧭 Make the **blocked product decisions** (see list below) | Business calls an agent shouldn't make for you | ~2–4h | T-024, T-025, T-026, OQ-2/3/4 |
| H-7 | ⚖️ Decide **privacy policy + ToS** approach (generator vs lawyer); own & host the result (agent can draft v1) | Legal ownership + hosting is yours | ~0.5d (+ lawyer = $ / weeks) | T-026; prerequisite for H-10 |
| H-8 | 🔑💳 Provision **production infra**: cloud host + managed Postgres + blob storage (R2/B2) + secrets manager + domain/DNS | Accounts, billing, domain ownership | ~0.5d | T-007 hosted deploy |
| H-9 | 💳 **Stripe** account if monetizing — business/identity/bank verification | Your business identity | ~1h + days wait | T-024 payments |
| H-10 | 🛂 Initiate **Google OAuth production verification + CASA** assessment for `gmail.readonly`/Calendar | You own the submission + engage an assessor | ~0.5h to start; **weeks–months** elapsed; annual **$$** | Gmail/Calendar for non-test users (T-027) |

## Later — to ship the mobile app broadly

| # | Task | Why it needs you | Effort | Unblocks |
|---|---|---|---|---|
| H-11 | 💳 Enroll in the **Apple Developer Program** ($99/yr) | Identity verification | ~1h + days wait | iOS release (T-029) |
| H-12 | 💳 Create a **Google Play Console** account ($25 once) | Your account | ~30m | Android release (T-029) |
| H-13 | 📱 **On-device test passes** (physical iPhone/Android): native Google sign-in, maps, camera/photos on a custom dev build | Needs your hardware; agent can't run it | ~1–2h/pass, recurring | T-011, T-020, T-029 |
| H-14 | 🛂 App-store **assets + privacy labels + age rating** (agent can draft copy) | Store accounts are yours; ratings are your declaration | ~0.5d | T-029 submission |

## Optional / when relevant

| # | Task | Effort |
|---|---|---|
| H-15 | 🔑💳 BestTime.app account for **real** place busyness (else the honest "typical" estimate stays) | ~30m |

---

## Decisions only you can make (cheap, high-leverage)

Pure decisions — once you answer, the agents can implement, and the matching open questions in
TASKS.md close.

- **Pricing model** — free-only / freemium / multi-tier? Which features are paid? (T-024)
- **Trips public or private by default?** Current default is public. (OQ-2)
- **Minimum user age**, and whether to support under-16 with parental consent. (OQ-4, T-025)
- **Booking/deals stance** — neutral, affiliate, or hybrid? (T-022)
- **Authoritative vs advisory AI** — where must output be verified vs disclaimed? (OQ-3, T-031)
- **Cloud host + region / data residency**, and the disclosed third-party sub-processors. (T-007, OQ-5)

---

## Critical path (shortest route to a usable, then launchable, product)

1. **H-1 → H-5** — real local QA works (you can actually use the app with real data).
2. **H-6** — make the product decisions; they unblock the most agent work for the least effort.
3. **H-8 + H-7** — hosted infra + privacy policy, so real users can be served.
4. **H-10** — Google verification (long lead time — *start it early*, it runs in the background).
5. **H-11 → H-14** — mobile store release once feature parity (T-011) and native features (T-020) land.
