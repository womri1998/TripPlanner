import { createApiClient } from "@tripplanner/core/api";
import { API_BASE_URL } from "./config";
import { secureTokenStore } from "./auth/tokenStore";

/**
 * The single API client for the app: the shared core client (ADR-0004) wired to React
 * Native's global `fetch` and the secure token store. Every screen calls the backend
 * through this, authenticated with the stored bearer token.
 */
export const api = createApiClient({
  baseUrl: API_BASE_URL,
  fetch,
  getToken: () => secureTokenStore.get()
});
