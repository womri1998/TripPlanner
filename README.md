# TripPlanner MVP

AI-native, Wanderlog-like trip planning workspace built with Next.js + TypeScript.

## Run locally

```bash
npm install
npm run dev
```

## MVP architecture

- **Domain schemas (`src/domain/schemas.ts`)**: strict Zod models for TripRequest, TripPlan, ItineraryDay, Stop, Warning, Alternative.
- **Agents (`src/agents/*`)**:
  - `PlannerAgent`: request -> day skeleton
  - `PlaceResearchAgent`: enriches stops with metadata + coordinates (mocked)
  - `LogisticsAgent`: transit estimates + day totals
  - `ConstraintCriticAgent`: feasibility warnings
  - `AlternativeAgent`: lighter-day suggestions
- **Orchestrator (`src/orchestrator/tripOrchestrator.ts`)**: validates each stage and produces final `TripPlan`.
- **Mock tools (`src/tools/*`)**: deterministic place/routing placeholders.
- **API routes (`app/api/trips/*`)**:
  - `POST /api/trips/plan`
  - `POST /api/trips/check`
  - `POST /api/trips/day-alternatives`
- **UI (`app/page.tsx`, `src/components/TripPlannerPage.tsx`)**:
  - left request panel
  - center itinerary workspace with warnings and lighter-day actions
  - right map-ready stop list placeholder

## Agent flow

1. Request is validated with `tripRequestSchema`.
2. Planner creates day skeleton.
3. Place research enriches stops.
4. Logistics computes transit + totals.
5. Critic adds feasibility warnings.
6. Alternative agent generates lighter options.
7. Final `TripPlan` is validated with `tripPlanSchema` and returned.

## Where to plug real APIs later

- **Places**: replace `src/tools/mockData.ts` with Google Places / Mapbox Geocoding.
- **Routes**: replace `src/tools/mockRouting.ts` with Google Routes / Mapbox Directions.
- **LLM planning/tool-calling**: replace internals of each agent while keeping schema contracts stable.
- **Persistence**: TODO add local JSON store or DB-backed trip save/load endpoint.

## Next milestones

1. Editable drag-and-drop stop ordering with recomputed logistics.
2. Persistent trip library per user/device.
3. Real map rendering with selectable pins and route lines.
4. Source confidence scoring + opening-hours checks.
5. Streaming multi-agent run timeline in UI.
