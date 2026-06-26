import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { PublicUser } from "@tripplanner/core/api";
import { api } from "../api";
import { secureTokenStore } from "../auth/tokenStore";

/** A tiny navigation stack — enough for the first slices without a navigation library. */
export type Route = { name: "trips" } | { name: "tripDetail"; tripId: string } | { name: "consult" };

interface AppState {
  /** undefined while restoring the session on launch; null when signed out. */
  user: PublicUser | null | undefined;
  route: Route;
  canGoBack: boolean;
  navigate(route: Route): void;
  back(): void;
  /** Replace the whole stack (e.g. jump to a freshly built trip and drop the chat). */
  reset(routes: Route[]): void;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

const AppStateContext = createContext<AppState | null>(null);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);
  const [stack, setStack] = useState<Route[]>([{ name: "trips" }]);

  // Restore an existing session on launch: if we hold a token, ask who we are.
  useEffect(() => {
    let active = true;
    (async () => {
      const token = await secureTokenStore.get();
      if (!token) {
        if (active) setUser(null);
        return;
      }
      try {
        const { user: current } = await api.session();
        if (active) setUser(current);
      } catch {
        await secureTokenStore.clear();
        if (active) setUser(null);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { user: signedIn, token } = await api.login(email, password);
    await secureTokenStore.set(token);
    setStack([{ name: "trips" }]);
    setUser(signedIn);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Best effort — clear locally regardless of the server response.
    }
    await secureTokenStore.clear();
    setStack([{ name: "trips" }]);
    setUser(null);
  }, []);

  const navigate = useCallback((route: Route) => setStack((current) => [...current, route]), []);
  const back = useCallback(() => setStack((current) => (current.length > 1 ? current.slice(0, -1) : current)), []);
  const reset = useCallback((routes: Route[]) => setStack(routes.length ? routes : [{ name: "trips" }]), []);

  const value = useMemo<AppState>(
    () => ({ user, route: stack[stack.length - 1], canGoBack: stack.length > 1, navigate, back, reset, login, logout }),
    [user, stack, navigate, back, reset, login, logout]
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
};

export const useApp = (): AppState => {
  const context = useContext(AppStateContext);
  if (!context) throw new Error("useApp must be used within an AppStateProvider.");
  return context;
};
