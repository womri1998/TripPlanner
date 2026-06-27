# Testing & acceptance

Proving the promised behavior is real and regression-proof. Several cases were specified in the
original plan but never exercised in the current checkout.

**Shipped:** ~241 unit/integration tests pass (`npx vitest run --testTimeout=20000`); the core
data model, constraint engine, weather, collaboration, and provider abstractions are covered.

## T-003 — Run and strengthen the real-provider acceptance test

**P1 · effort: M · owner: mixed · status: todo** (needs real keys = FOUNDER-TODO H-1…H-4)

The opt-in live test has never run in the current checkout and only checks day count, place IDs,
and one polyline.

- [ ] Run `RUN_LIVE_INTEGRATION_TESTS=true npm run test:live` with real credentials.
- [ ] Exercise OpenAI and Gemini separately.
- [ ] Verify rich Google fields: coordinates, rating/count, address, hours, website, Maps URL,
      summaries/reviews, attributed photos.
- [ ] Verify route segments have real duration, distance, mode, navigation URL, overview polyline.
- [ ] Assert real mode never silently returns mock data.
- [ ] Verify a refinement reroutes only affected days.
- [ ] Keep the test opt-in and document its expected API cost.

Done when the two-day Paris acceptance scenario passes against real services.

## T-004 — Finish map/itinerary synchronization and Maps SDK tests

**P1 · effort: M · owner: agent · status: todo**

`tests/mapLayers.test.ts` tests only two pure styling helpers — no mocked Maps SDK, no
card/marker/polyline interaction.

- [ ] Add a mocked Maps JavaScript SDK integration test.
- [ ] Verify trip/day/segment layers render the right routes and markers.
- [ ] Verify no artificial overnight connections between days.
- [ ] Verify place-card selection updates the map.
- [ ] Verify marker selection focuses the matching itinerary card.
- [ ] Verify route-segment selection highlights the leg and mutes the rest of the day.
- [ ] Decide whether Activities and Routing show together or add explicit cross-page navigation.
- [ ] Verify mixed-mode styling and whole-day-link suppression.

Done when synchronization is bidirectional, visible, and covered beyond helper-function tests.

## T-005 — Add the remaining planner failure and repair tests

**P1 · effort: M · owner: agent · status: todo**

- [ ] Test unresolved and ambiguous place candidates.
- [ ] Test partial Google Place Details responses.
- [ ] Test unavailable routes and mixed available/unavailable days.
- [ ] Test Google/LLM API failures without mock fallback.
- [ ] Test that infeasible schedules trigger at most one LLM repair pass.
- [ ] Test that only affected days are sent to and replaced by the repair pass.
- [ ] Test that failed repairs preserve the initial plan and expose a visible warning.
- [ ] Test photo-proxy validation, `no-store` headers, and attribution rendering.

Done when the failure behavior promised by the real-provider plan is deterministic and
regression-tested.

## T-006 — Verify the complete multi-user workflow in the browser

**P1 · effort: M · owner: mixed · status: todo**

Unit tests cover the data model, but the account/collaboration experience has not been verified
end to end with multiple real sessions.

- [ ] Register and log in with a local account.
- [ ] Sign in with Google and link Google to an existing local account.
- [ ] Create a shared trip and join it from a second account.
- [ ] Save different budgets, pace, interests, food, accessibility, must-see, exclusion, notes per member.
- [ ] Exercise owner, editor, voter, and viewer permissions through the UI.
- [ ] Create, vote in, close, and display results for a poll.
- [ ] Rebuild the itinerary and confirm each member's preferences reach the LLM prompt and appear.
- [ ] Add browser-level regression coverage for these workflows.

Done when two users can complete the full collaboration flow without direct API calls.
