/**
 * `@tripplanner/core` — the framework-agnostic domain shared by every client and the backend.
 *
 * This barrel surfaces the itinerary schemas and the capability ports (the two things nearly
 * every consumer needs). The remaining domain modules — constraint engine, money, geo,
 * estimates, meals, transport, weather, etc. — are available as deep imports, e.g.
 * `import { ... } from "@tripplanner/core/constraintEngine"`.
 *
 * Boundary rule (ADR-0004): nothing under this package may import react/react-native/next or
 * Node-only modules. Keep it pure TypeScript.
 */
export * from "./schemas";
export * from "./ports";
export * from "./api";
