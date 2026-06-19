# TripPlanner MVP

AI-native, Wanderlog-like trip planning workspace built with Next.js + TypeScript.

## Run locally

```bash
npm install
npm run dev
```

## Provider configuration

The app supports provider-based travel data adapters with environment-variable switching:

```bash
TRAVEL_DATA_PROVIDER=mock   # default fallback
# or
TRAVEL_DATA_PROVIDER=google
GOOGLE_MAPS_API_KEY=your_key_here
```

Behavior:
- If `TRAVEL_DATA_PROVIDER=google` but `GOOGLE_MAPS_API_KEY` is missing, the app automatically falls back to mock mode.
- Mock mode always works with no external keys.

## MVP architecture

- **Domain schemas (`src/domain/schemas.ts`)**: strict Zod models for TripRequest, TripPlan, ItineraryDay, Stop, Warning, Alternative.
- **Provider errors (`src/domain/providerSchemas.ts`)**: structured provider error codes for key failure modes.
- **Travel provider interfaces (`src/tools/providers/types.ts`)**:
  - `ITravelDataProvider`
  - `IPlaceProvider`
  - `IRoutesProvider`
- **Concrete providers (`src/tools/providers/*`)**:
  - `MockTravelDataProvider`
  - `GoogleTravelDataProvider` (with `GooglePlacesProvider` + `GoogleRoutesProvider` adapters)
  - placeholders: `FutureMapboxProvider`, `FutureWebSearchProvider`
- **Constraint engine (`src/domain/constraintEngine.ts`)**: deterministic day feasibility scoring (activity/transit/committed time, meal gaps, early/late schedules, stop density, transit load, missing coordinates, backtracking, impossible assumptions).
- **Agents (`src/agents/*`)**:
  - `PlannerAgent`: request -> day skeleton
  - `PlaceResearchAgent`: enriches stops via provider interface
  - `LogisticsAgent`: route estimates via provider interface
  - `ConstraintCriticAgent`: feasibility warnings
  - `AlternativeAgent`: lighter-day suggestions
- **Orchestrator (`src/orchestrator/tripOrchestrator.ts`)**: selects provider from env config and validates final `TripPlan`.
- **API routes (`app/api/trips/*`)**:
  - `POST /api/trips/plan`
  - `POST /api/trips/check`
  - `POST /api/trips/day-alternatives`

## Error handling implemented

Structured handling for:
- missing API key
- no place found
- ambiguous place result
- route unavailable
- quota/API/network failure

Provider failures degrade gracefully with fallback stop/route behavior and warnings preserved in itinerary state.

## Where to plug real APIs later

- Extend provider factory to support runtime Mapbox selection.
- Implement `FutureMapboxProvider` and `FutureWebSearchProvider`.
- Replace or augment Google adapters with richer place details, opening hours, and confidence scoring.

## Next milestones

1. Editable drag-and-drop stop ordering with recomputed logistics.
2. Persistent trip library per user/device.
3. Real map rendering with selectable pins and route lines.
4. Source confidence scoring + opening-hours checks.
5. Streaming multi-agent run timeline in UI.
