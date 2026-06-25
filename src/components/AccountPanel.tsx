"use client";

import { useEffect, useState } from "react";
import { PublicUser, UserProfile } from "../collaboration/schemas";

export type AuthState = { user: PublicUser | null; profile: UserProfile | null };

const jsonRequest = async <T,>(url: string, method: string, body?: unknown): Promise<T> => {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Request failed.");
  return data as T;
};

export function AccountPanel({
  open,
  auth,
  onClose,
  onAuthChange
}: {
  open: boolean;
  auth: AuthState;
  onClose: () => void;
  onAuthChange: (auth: AuthState) => void;
}): React.ReactElement | null {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [profile, setProfile] = useState<UserProfile | null>(auth.profile);
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => setProfile(auth.profile), [auth.profile]);
  if (!open) return null;

  const authenticate = async (): Promise<void> => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await jsonRequest<{ user: PublicUser }>(
        mode === "login" ? "/api/auth/login" : "/api/auth/register",
        "POST",
        mode === "login" ? { email, password } : { email, password, name }
      );
      const session = await jsonRequest<AuthState>("/api/auth/session", "GET");
      onAuthChange({ ...session, user: result.user });
      setPassword("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async (): Promise<void> => {
    if (!profile) return;
    setBusy(true);
    setMessage(null);
    try {
      const saved = await jsonRequest<UserProfile>("/api/profile", "PATCH", profile);
      setProfile(saved);
      onAuthChange({ ...auth, profile: saved, user: auth.user ? { ...auth.user, name: saved.displayName, image: saved.avatarUrl } : null });
      setMessage("Profile saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const logout = async (): Promise<void> => {
    await jsonRequest("/api/auth/logout", "POST");
    onAuthChange({ user: null, profile: null });
    onClose();
  };

  const enablePassword = async (): Promise<void> => {
    setBusy(true);
    setMessage(null);
    try {
      await jsonRequest("/api/auth/password", "POST", { password: newPassword });
      setNewPassword("");
      onAuthChange({ ...auth, user: auth.user ? { ...auth.user, localPasswordEnabled: true } : null });
      setMessage("Local password enabled.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="account-modal" role="dialog" aria-modal="true" aria-label="TripPlanner account" onMouseDown={(event) => event.stopPropagation()}>
        <div className="section-heading">
          <div><span className="eyebrow">Account</span><h2>{auth.user ? "Your travel profile" : "Sign in to collaborate"}</h2></div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close account panel">×</button>
        </div>
        {message && <div className="account-message">{message}</div>}

        {!auth.user ? (
          <>
            <div className="auth-tabs">
              <button type="button" className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Log in</button>
              <button type="button" className={mode === "register" ? "active" : ""} onClick={() => setMode("register")}>Create account</button>
            </div>
            <div className="auth-form">
              {mode === "register" && <label>Name<input value={name} onChange={(event) => setName(event.target.value)} /></label>}
              <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
              <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 12 characters" /></label>
              <button type="button" className="primary-action" disabled={busy} onClick={() => void authenticate()}>{busy ? "Working…" : mode === "login" ? "Log in" : "Create account"}</button>
            </div>
            <div className="auth-divider"><span>or</span></div>
            <a className="google-auth-button" href="/api/auth/google/start?mode=login">Continue with Google</a>
          </>
        ) : profile ? (
          <>
            <div className="account-identity">
              <div className="avatar">{auth.user.image ? <img src={auth.user.image} alt="" /> : auth.user.name.slice(0, 1).toUpperCase()}</div>
              <div><strong>{auth.user.name}</strong><span>{auth.user.email}</span></div>
            </div>
            <div className="form-grid profile-form">
              <label className="span-2">Display name<input value={profile.displayName} onChange={(event) => setProfile({ ...profile, displayName: event.target.value })} /></label>
              <label className="span-2">Home city<input value={profile.homeCity} onChange={(event) => setProfile({ ...profile, homeCity: event.target.value })} /></label>
              <label className="span-2">Bio<textarea value={profile.bio} onChange={(event) => setProfile({ ...profile, bio: event.target.value })} /></label>
              <label>Default budget<select value={profile.defaultPreferences.budgetLevel ?? ""} onChange={(event) => setProfile({ ...profile, defaultPreferences: { ...profile.defaultPreferences, budgetLevel: event.target.value ? event.target.value as "low" | "medium" | "high" : undefined } })}><option value="">Ask each trip</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
              <label>Default pace<select value={profile.defaultPreferences.pace ?? ""} onChange={(event) => setProfile({ ...profile, defaultPreferences: { ...profile.defaultPreferences, pace: event.target.value ? event.target.value as "relaxed" | "balanced" | "intense" : undefined } })}><option value="">Ask each trip</option><option value="relaxed">Relaxed</option><option value="balanced">Balanced</option><option value="intense">Intense</option></select></label>
              <label className="span-2">Interests<input value={profile.defaultPreferences.interests.join(", ")} onChange={(event) => setProfile({ ...profile, defaultPreferences: { ...profile.defaultPreferences, interests: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) } })} /></label>
              <label className="span-2">Food preferences<input value={profile.defaultPreferences.foodPreferences.join(", ")} onChange={(event) => setProfile({ ...profile, defaultPreferences: { ...profile.defaultPreferences, foodPreferences: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) } })} /></label>
              <label className="span-2">Accessibility needs<input value={profile.defaultPreferences.accessibilityNeeds.join(", ")} onChange={(event) => setProfile({ ...profile, defaultPreferences: { ...profile.defaultPreferences, accessibilityNeeds: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) } })} /></label>
            </div>
            <button type="button" className="primary-action" disabled={busy} onClick={() => void saveProfile()}>Save profile</button>
            <div className="linked-accounts">
              <h3>Sign-in methods</h3>
              <div><span>Google</span>{auth.user.googleLinked ? <strong>Linked</strong> : <a href="/api/auth/google/start?mode=link">Link account</a>}</div>
              <div><span>Local password</span>{auth.user.localPasswordEnabled ? <strong>Enabled</strong> : <div className="inline-password"><input type="password" placeholder="New 12+ character password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /><button type="button" onClick={() => void enablePassword()}>Enable</button></div>}</div>
            </div>
            <button type="button" className="danger-text-button" onClick={() => void logout()}>Log out</button>
          </>
        ) : null}
      </section>
    </div>
  );
}
