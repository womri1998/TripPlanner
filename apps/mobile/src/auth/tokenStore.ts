import * as SecureStore from "expo-secure-store";
import type { AuthTokenPort } from "@tripplanner/core/ports";

const KEY = "tripplanner.bearer";

/**
 * AuthTokenPort backed by the iOS Keychain / Android Keystore via expo-secure-store
 * (ADR-0003 §D5, ADR-0004 capability ports). Holds the bearer token the backend issues
 * from `/api/auth/token`.
 */
export const secureTokenStore: AuthTokenPort = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (token: string) => SecureStore.setItemAsync(KEY, token),
  clear: () => SecureStore.deleteItemAsync(KEY)
};
