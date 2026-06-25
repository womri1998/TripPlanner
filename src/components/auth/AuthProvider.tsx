"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AccountPanel, AuthState } from "../AccountPanel";

type AuthContextValue = {
  auth: AuthState;
  setAuth: (auth: AuthState) => void;
  /** Re-fetch the session from the server (after login/logout elsewhere). */
  refresh: () => void;
  /** Open the account / profile modal. */
  openAccount: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>.");
  return value;
}

/**
 * App-wide authentication state. Holds the session + profile, exposes the
 * account modal, and surfaces OAuth redirect errors. Lifted out of the old
 * monolithic page so every route shares one source of truth.
 */
export function AuthProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [auth, setAuth] = useState<AuthState>({ user: null, profile: null });
  const [accountOpen, setAccountOpen] = useState(false);

  const refresh = useCallback(() => {
    fetch("/api/auth/session")
      .then((response) => response.json())
      .then((session: AuthState) => setAuth(session))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
    const authError = new URLSearchParams(window.location.search).get("authError");
    if (authError) {
      setAccountOpen(true);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [refresh]);

  return (
    <AuthContext.Provider value={{ auth, setAuth, refresh, openAccount: () => setAccountOpen(true) }}>
      {children}
      <AccountPanel
        open={accountOpen}
        auth={auth}
        onClose={() => setAccountOpen(false)}
        onAuthChange={(next) => setAuth(next)}
      />
    </AuthContext.Provider>
  );
}
