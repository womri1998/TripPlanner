/**
 * Small key/value persistence for client-local state (drafts, cached trips, preferences).
 * Web → localStorage/IndexedDB; Expo → AsyncStorage/SecureStore; Tauri → store plugin.
 * This is client cache only — the backend remains the source of truth.
 */
export interface StoragePort {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * Holds the bearer token the phone app mints for native/in-car clients (ADR-0003 §D5).
 * Backed by the platform secure store where available (Keychain / Keystore), so it is kept
 * separate from the general {@link StoragePort}.
 */
export interface AuthTokenPort {
  /** Current bearer token, or null when signed out. */
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}
