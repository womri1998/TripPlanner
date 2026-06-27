# Traveler-facing features

The competitor-gap feature backlog (from comparing TripPlanner to Wanderlog Pro and Lambus). The
first five are practical travel-day table stakes; the rest are edge-builders. Rating scale:
**Value 1–5** = user value; **Complexity 1–5** = production complexity from the current repo.

**Shipped (related):** weather chips + refresh + rain-proof; events + on-device busyness; social
feed/follow + clone; Gmail auto-fill; Calendar sync; in-app notifications; cost estimates + metric
explorer; versioning + proposals. Photos have web scaffolding (T-020 finishes them natively).

## T-012 — Offline travel mode across web and mobile

**P1 · effort: L · owner: agent · status: todo** · **Value 5/5 · Complexity 4/5**
Wanderlog/Lambus both position offline as a paid travel-day feature. TripPlanner has offline *mock
providers* for dev, not offline *product behavior*. Biggest practical gap against both competitors.

- [ ] Define v1 offline scope: trip list, selected trip, itinerary, maps/routing summary,
      documents/photos metadata, tasks, expenses, emergency notes, schedule.
- [ ] User-controlled "Available offline" action per trip.
- [ ] Cache normalized trip data, selected photo thumbnails, route polylines, essential place data.
- [ ] Clear offline state in the UI distinguishing cached from live/refreshed data.
- [ ] Queue safe offline edits where possible: task status, notes, expenses, manual itinerary edits.
- [ ] Conflict handling for edits made while another tripmate changes the trip online.
- [ ] Mobile first, then PWA/web if still valuable.
- [ ] Tests for cache serialization, stale indicators, conflict resolution, no-secret leakage.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Offline edit scope | Read-only v1 | Queue edits + sync | Start read-only + tasks/expenses; itinerary edits after a conflict model. |
| Map offline | Cache polylines/place cards | Tile provider with offline packs | Start polylines/place cards; full tiles are heavier + licensing. |
| Storage layer | Web IndexedDB + RN SQLite | One abstract local DB | Define a `StoragePort` contract in core, implement per platform. |
| Privacy | Cache all by default | Per-trip opt-in | Per-trip opt-in; docs/photos need extra caution + remote-wipe later. |

Done when a traveler can open a marked trip in airplane mode and still see the day plan, tasks, key
addresses, routing summaries, costs, and cached confirmations.

## T-013 — Flight disruption and transport status handling

**P1 · effort: M · owner: agent · status: todo** · **Value 4/5 · Complexity 3/5**
Gmail auto-fill parses bookings, but there's no live flight status, delay/cancellation risk, gate
changes, or downstream itinerary impact.

- [ ] Extend booking extraction to first-class flight/train/bus reservation records.
- [ ] Transport-status provider interface (mock first, live behind config).
- [ ] Surface delays, cancellations, terminal/gate, check-in windows, baggage notes.
- [ ] Feed delays into the constraint engine so downstream activities become "at risk."
- [ ] "Repair around disruption" flow proposing a minimal change, user-reviewed before applying.
- [ ] Notification rules for high-impact changes.
- [ ] Test booking parsing, provider failures, stale status, delay-driven warnings.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Data source | Parse Gmail/calendar only | Add paid flight-status API | Start parsed + manual; add a provider interface for a paid swap-in. |
| Automation | Auto-update times | Suggest + require approval | Require approval; versioning for reversibility. |
| Model shape | Flights as todos | Dedicated reservation records | Dedicated reservations; todos reference them. |
| Privacy | Persist email snippets | Persist extracted fields + source ref | Extracted fields only; keep Gmail read-only, no message bodies. |

Done when a delayed flight can be represented, shown, warned about, and used to generate a reviewed
repair proposal.

## T-014 — Travel document vault

**P1 · effort: L · owner: agent · status: todo** · **Value 5/5 · Complexity 4/5**
No explicit vault for passports, visas, insurance, licenses, tickets, vouchers, confirmations, or
emergency contacts. Harder privacy/security than normal photos.

- [ ] Define document types: passport, visa, insurance, license, voucher, reservation, ticket,
      medical, emergency, other.
- [ ] Decide attachment level: trip / traveler / day / activity / reservation / all.
- [ ] Upload, list, preview/download, delete, permission checks.
- [ ] "Private to me" vs "shared with trip" visibility.
- [ ] Encrypt document metadata + bytes per the T-007 / T-020 storage decisions.
- [ ] Offline availability only after a separate opt-in + local-device warning.
- [ ] Retention/delete/export for account + trip deletion.
- [ ] Tests for authz, visibility, deletion, no public/social exposure.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Storage reuse | Reuse `PhotoStorageProvider` | Separate `DocumentStorageProvider` | Reuse blob primitives, separate document service/model for stricter policy. |
| Encryption | Server-side only | App-level envelope per doc | Passports/visas: envelope encryption + server-side key management at minimum. |
| Sharing | Trip docs visible to all | Per-document visibility | Per-document; default sensitive docs private. |
| UX | Generic file list | Structured vault w/ expiry | Structured vault; expiry can drive tasks/alerts. |

Done when a traveler can store, privately view (offline if opted in), and selectively share
essential documents without leaking into public trips, feeds, exports, or logs.

## T-015 — Route optimization and stop reordering

**P1 · effort: M · owner: agent · status: todo** · **Value 4/5 · Complexity 3/5**
Routes/overloaded-day flags exist, but no user-facing "optimize this day" that reorders stops to
cut travel time while respecting reservations, hours, meals, preferences, must-sees.

- [ ] Pure optimization request model: day, locked stops, hard time windows, preferred mode, max
      walking/transit, meal locks, user intent.
- [ ] Deterministic v1 optimizer per day using existing route/duration data.
- [ ] Preserve locked reservations + fixed-time bookings.
- [ ] Return a diff before applying: reorder, time saved, tradeoffs, warnings.
- [ ] UI on Routing/Activities: "Optimize day", "Try less walking", "Cluster by area", "Undo".
- [ ] Tests for locked stops, mixed modes, unavailable routes, meal placement, before/after scores.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Optimizer | Own heuristic | Paid route-opt API | Start own heuristic; add a provider seam if quality is weak. |
| User control | One-click auto-apply | Preview diff then apply | Preview diff; versioning makes it natural. |
| Scope | Within a day | Across days too | Day-only first; cross-day is harder to explain/undo. |
| Constraints | Travel time only | Multi-objective | Multi-objective score, short UI explanation. |

Done when a user can optimize a day, see why it changed, apply/reject, and keep reservations/locked
stops.

## T-016 — Expense splitting, settlement, and export

**P1 · effort: M · owner: agent · status: todo** · **Value 4/5 · Complexity 3/5**
Good estimated-cost analytics exist, but no practical group ledger: who paid, who owes whom, split
rules, settlement, receipts, export.

- [ ] Expense ledger separate from estimated itinerary costs.
- [ ] Payer, participants, split mode (equal/shares/exact/percentage), category, currency, paid
      date, receipt, related item.
- [ ] Convert to home currency for reporting while preserving original currency.
- [ ] Settlement summary: "who owes whom" with minimal transfers.
- [ ] Let Gmail booking matches create reviewed ledger entries (not just itinerary estimates).
- [ ] CSV/XLSX export + printable summary.
- [ ] Permission rules for view/add/edit/settle.
- [ ] Tests for multi-currency rounding, member leave/removal, private expenses, settlement math.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Cost model | Merge estimates + real | Keep separate | Keep separate; combined views, avoid double-counting. |
| Privacy | All members see all | Per-expense/private | Default shared for group; allow private personal expenses. |
| Payments | Track settlement only | Integrate providers | Settlement only; payment integrations add compliance burden. |
| Currency | Convert at current rate | Store rate at expense date | Store applied rate + source so totals are stable. |

Done when a group can record actual costs, see settlement balances, avoid double-counting
estimates, and export the ledger.

## T-017 — Traveler-friendly exports and shares

**P2 · effort: S · owner: agent · status: todo** · **Value 3/5 · Complexity 2/5**
Only JSON import/export exists today (dev/backup, not traveler-facing).

- [ ] PDF itinerary export (days, stops, reservations, addresses, emergency info, tasks, notes).
- [ ] CSV/XLSX for expenses + reservations.
- [ ] GPX/KML for route/stop geometry **if licensing permits** (T-027 Maps ToS).
- [ ] `.ics` calendar export for users who don't connect Google Calendar.
- [ ] Public/share-link settings excluding private documents/expenses/member data.
- [ ] Export tests asserting private data is excluded.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| PDF | Server HTML-to-PDF | Client print stylesheet | Start print/PDF from browser; server PDF later. |
| Route export | Export Google geometry | Recompute/permitted provider | Verify provider terms before GPX/KML; don't assume Google geometry is redistributable. |
| Share links | Public-by-default pages | Explicit share scopes | Keep public pages, but exports need explicit private-data scopes. |

Done when a non-technical traveler can produce a useful PDF + expense export without exposing
private material.

## T-018 — In-trip group chat, comments, and push notifications

**P2 · effort: L · owner: agent · status: todo** · **Value 4/5 · Complexity 4/5**
Polls/proposals/versions/notifications exist, but no lightweight group conversation; users still
coordinate in WhatsApp/iMessage and TripPlanner misses planning context.

- [ ] Trip-level discussion threads + item-level comments (stops, reservations, expenses, tasks, docs).
- [ ] Mentions + notification preferences.
- [ ] Push notifications for mobile once deployment-grade storage exists (T-007).
- [ ] AI summarizes unresolved discussion into planning constraints **only after user confirmation**.
- [ ] Moderation/report/delete for public/social comments (ties to [safety-content.md](safety-content.md) T-025).
- [ ] Tests for permissions, deletion, notification fanout, AI-summary consent.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Chat shape | Free-form trip chat | Structured comments on objects | Start structured; add a general thread later. |
| AI use | Auto-mine chat | Explicit promotion to constraints | Explicit promotion only; private chat shouldn't silently steer plans. |
| Real time | Polling | WebSocket/SSE/push | Polling first; real-time after T-007. |
| Retention | Keep forever | Retention/delete controls | Delete/export controls from the start. |

Done when tripmates can coordinate inside the trip, get relevant notifications, and selectively turn
conversation into planning inputs.

## T-019 — Packing-list templates and smart pre-trip preparation

**P2 · effort: S · owner: agent · status: todo** · **Value 3/5 · Complexity 2/5**
The task board is strong but needs reusable templates + trip-aware generation.

- [ ] Reusable checklist templates by trip type: city break, road trip, hiking, beach, winter,
      international, business, family, festival.
- [ ] Generate packing items from destination, dates, weather, activities, lodging, transport, prefs.
- [ ] Shared vs personal packing items.
- [ ] Per-person assignment + "packed for everyone" states.
- [ ] Template editing + saved personal defaults.
- [ ] Tests for weather/activity-driven inclusion + duplicate prevention.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Template source | Hard-coded starters | User-editable library | Hard-code v1 but model as editable records. |
| Scope | Shared only | Personal + shared | Both; passports/meds personal, sunscreen/adapter shared. |
| AI | LLM generates all | Deterministic + LLM supplement | Deterministic first; LLM explains/adds niche items. |

Done when creating a trip produces a genuinely useful prep list with packing, documents,
reservation windows, and weather/activity-specific items.

## T-020 — Finish and productize hierarchical trip photos

**P2 · effort: XL · owner: mixed · status: todo** · **Value 5/5 · Complexity 5/5**
TripPlanner edge-builder (neither competitor has the planned trip/day/segment/activity
auto-labeling depth). Web has local upload/auto-label scaffolding; the rest is native + privacy.

- [ ] Finish native media-library + camera ports (T-011/T-010).
- [ ] Native library import with reliable PhotoKit/MediaStore timestamp + location metadata.
- [ ] One-tap review for low-confidence matches + manual reassignment.
- [ ] Quota/tier enforcement against the billing owner once T-007 storage exists ([monetization.md](monetization.md) T-024).
- [ ] Production blob provider (R2/B2) behind the existing provider seam.
- [ ] Privacy controls: visibility, delete-by-uploader, "remove my contributions."
- [ ] Background/on-open sync only after UX + battery policy defined.
- [ ] Tests for dedup, attachment matching, low-confidence flags, quota, permissions, deletion.

| Decision | Option A | Option B | Recommendation |
|---|---|---|---|
| Web vs native first | Richer web bulk import | Jump to native import | Native for reliable metadata; web as manual fallback. |
| Background sync | On-open only | Opportunistic background | On-open first; background after battery/privacy proven. |
| Billing | Owner pays | Split / uploader pays | Owner-owns default, per-trip cap, visible quota. |
| Free tier | Google Photos link only | Export to app album | Link-only first; API export adds restricted-scope burden. |

Done when a native user can bulk-import trip photos and most attach correctly to the right
activity/day, with clear review for uncertain matches.

## T-042 — Everyday & local "real-world plans" (weekly-use retention)

**P1 · effort: M · owner: agent · status: todo** — promoted from OQ-6; the weekly-use retention play.

Expand the output from *trips* to *real-world plans* that don't require travel: **date night, food
crawl, weekend plan, a day out.** Same stack — places, routes, constraints, verification,
group-awareness — without a multi-day/destination assumption. Strategic goal: turn a
few-times-a-year travel app into a **weekly-use local app** (the primary retention lever), and the
natural landing surface for saved-intent captures ([intent-ingestion.md](intent-ingestion.md): a
saved restaurant reel → a date-night plan tonight).

- [ ] Generalize the plan/request model so a "plan" can be a single local outing (one evening/day,
      no lodging/flights) — not only a multi-day trip. Keep trips as a superset.
- [ ] Add quick-start plan types: date night, food crawl, day out, weekend — each seeding sensible
      defaults (duration, pace, time-of-day, party).
- [ ] Reuse verification + routing + cost estimates; suppress trip-only concepts (overnight, lodging,
      inter-city transport) for single-outing plans.
- [ ] Make it composition-aware ([ai-planning.md](ai-planning.md) T-043): a couple's date night vs a
      family day out differ.
- [ ] Entry points from Discover, the saved-intent inbox (T-038), and "near me now."
- [ ] Tests for single-outing generation, trip-only-field suppression, and local (no-travel) plans.

Done when a user can generate a verified local outing (date night, food crawl, day out) in a few
taps, reusing the planning engine, and come back to do it weekly.
