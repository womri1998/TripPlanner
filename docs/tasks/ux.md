# UX, accessibility & global readiness

User-facing presentation: design polish, accessibility, internationalization, and time-zone
correctness.

**Shipped (UI/UX polish pass):** adaptive plan-entry flow; a reusable feedback layer
(toasts/skeletons/progress, honoring `prefers-reduced-motion`); a full semantic color-token system
with **dark mode** (`[data-theme="dark"]` + ThemeToggle); `:focus-visible` rings + keyboard-operable
cards (a11y); tag-input chips + advanced-field disclosure; a kanban Tasks board with persistence;
Activities List/Split/Map layout toggle; a chip-density pass. Convention: never add raw hex/`white`
to CSS — use a token; use the feedback components, not inline loading/error text.

## T-030 — Global readiness: internationalization, localization, and time zones

**P2 · effort: L · owner: agent · status: todo** (time-zone correctness is a P1-grade correctness risk)

No i18n framework exists (UI is English-only; current `locale` usage is only number/date
formatting). Time-zone handling across itinerary/flights/calendar is unverified for an inherently
cross-border product.

- [ ] Introduce an i18n framework, externalize UI strings, pick initial locales.
- [ ] Localize dates, numbers, and currency presentation (expenses already store currency; display
      needs locale awareness); add RTL support.
- [ ] Audit time-zone correctness: itinerary times, flight arrival/departure across zones, and
      calendar sync (`CALENDAR_TIME_ZONE` is a single static value today) — store/display zone-aware
      times per destination.
- [ ] Decide LLM output language (follow the user's locale) while keeping verified facts
      locale-independent.
- [ ] Tests for locale formatting and for itineraries/flights crossing time zones.

Done when the app can present in more than one language/locale and itinerary/flight/calendar times
are correct across time zones.

## Open / parked a11y follow-ups

- Sparkline SVG-point drill-down is still click-only (same day selection is keyboard-reachable via
  day tabs / select, so low priority).
- A broader WCAG audit + mobile (React Native) screen-reader testing is not yet scoped — fold into
  T-030 or a dedicated pass when launch nears.
