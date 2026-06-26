/**
 * The shared, typed API client (ADR-0004). Web, mobile, desktop, and car all talk to the
 * existing backend through this one module, authenticated with a bearer token.
 */
export * from "./http";
export * from "./types";
export * from "./client";
