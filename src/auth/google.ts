import { randomUUID } from "node:crypto";
import { profileSchema } from "../collaboration/schemas";
import { updateStore, UserRecord } from "../collaboration/store";
import { hashToken, pkceChallenge, randomToken } from "./crypto";
import { safeReturnPath } from "./safeRedirect";

type GoogleTokenResponse = {
  id_token?: string;
  error?: string;
  error_description?: string;
};

type GoogleIdentity = {
  sub?: string;
  email?: string;
  email_verified?: string;
  name?: string;
  picture?: string;
  aud?: string;
  iss?: string;
  exp?: string;
  nonce?: string;
};

export const createGoogleAuthorization = async (
  origin: string,
  mode: "login" | "link",
  userId: string | undefined,
  returnToInput: string | null
): Promise<string> => {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  if (!clientId) throw Object.assign(new Error("GOOGLE_OAUTH_CLIENT_ID is not configured."), { status: 503, code: "GOOGLE_OAUTH_NOT_CONFIGURED" });
  const redirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI ?? `${origin}/api/auth/google/callback`;
  const state = randomToken();
  const codeVerifier = randomToken(48);
  const nonce = randomToken();
  const returnTo = safeReturnPath(returnToInput);
  await updateStore((database) => {
    const now = new Date();
    database.oauthStates = database.oauthStates.filter((candidate) => new Date(candidate.expiresAt) > now);
    database.oauthStates.push({
      stateHash: hashToken(state),
      codeVerifier,
      nonce,
      mode,
      userId,
      returnTo,
      redirectUri,
      expiresAt: new Date(now.getTime() + 10 * 60_000).toISOString()
    });
  });
  const parameters = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: pkceChallenge(codeVerifier),
    code_challenge_method: "S256",
    prompt: "select_account",
    include_granted_scopes: "true"
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${parameters.toString()}`;
};

/**
 * Native Google sign-in (ADR-0003 §D5): verify an ID token obtained on-device (e.g. via
 * expo-auth-session) and find/create/link the matching user — the login-mode equivalent of
 * {@link consumeGoogleCallback}, but stateless (no stored OAuth state).
 *
 * The ID token's audience must be one of the configured client IDs: `GOOGLE_OAUTH_CLIENT_ID`
 * plus any in `GOOGLE_OAUTH_NATIVE_CLIENT_IDS` (comma-separated — the iOS/Android/Web client
 * IDs the mobile app authenticates with). Verification (signature, aud, iss, exp,
 * email_verified) goes through Google's tokeninfo endpoint, mirroring the web flow.
 */
export const signInWithGoogleIdToken = async (idToken: string): Promise<UserRecord> => {
  if (typeof idToken !== "string" || !idToken.trim()) {
    throw Object.assign(new Error("A Google ID token is required."), { status: 400, code: "MISSING_ID_TOKEN" });
  }
  const audienceAllowlist = [
    process.env.GOOGLE_OAUTH_CLIENT_ID,
    ...(process.env.GOOGLE_OAUTH_NATIVE_CLIENT_IDS ?? "").split(",").map((value) => value.trim())
  ].filter(Boolean) as string[];
  if (!audienceAllowlist.length) {
    throw Object.assign(new Error("Google OAuth is not configured."), { status: 503, code: "GOOGLE_OAUTH_NOT_CONFIGURED" });
  }

  const identityResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, { cache: "no-store" });
  const identity = await identityResponse.json() as GoogleIdentity;
  const verificationFailure = !identityResponse.ok
    ? "tokeninfo_request_failed"
    : !identity.sub || !identity.email
      ? "incomplete_identity"
      : identity.email_verified !== "true"
        ? "email_unverified"
        : !audienceAllowlist.includes(identity.aud ?? "")
          ? "audience_mismatch"
          : !(identity.iss === "accounts.google.com" || identity.iss === "https://accounts.google.com")
            ? "issuer_mismatch"
            : Number(identity.exp) * 1000 <= Date.now()
              ? "token_expired"
              : undefined;
  if (verificationFailure) {
    throw Object.assign(new Error("Google identity verification failed."), {
      status: 401,
      code: "INVALID_GOOGLE_IDENTITY",
      reason: verificationFailure,
      logMessage: `Native Google sign-in verification failed: ${verificationFailure}.`,
      logContext: { reason: verificationFailure }
    });
  }

  const email = identity.email!.toLowerCase();
  return updateStore((database) => {
    const now = new Date().toISOString();
    // Login semantics: match by Google subject first, then by email (links an existing local account).
    const target = database.users.find((candidate) => candidate.googleSub === identity.sub)
      ?? database.users.find((candidate) => candidate.email === email);
    if (!target) {
      const created: UserRecord = {
        id: randomUUID(),
        email,
        name: identity.name ?? email.split("@")[0],
        image: identity.picture,
        googleSub: identity.sub,
        googleEmail: email,
        createdAt: now,
        updatedAt: now
      };
      database.users.push(created);
      database.profiles.push(profileSchema.parse({
        userId: created.id,
        displayName: created.name,
        avatarUrl: created.image,
        defaultPreferences: { interests: [], foodPreferences: [], accessibilityNeeds: [], mustSee: [], exclusions: [] }
      }));
      return created;
    }
    target.googleSub = identity.sub;
    target.googleEmail = email;
    target.image ??= identity.picture;
    target.name ||= identity.name ?? email.split("@")[0];
    target.updatedAt = now;
    return target;
  });
};

export const consumeGoogleCallback = async (
  state: string,
  code: string
): Promise<{ user: UserRecord; returnTo: string }> => {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw Object.assign(new Error("Google OAuth credentials are not configured."), { status: 503, code: "GOOGLE_OAUTH_NOT_CONFIGURED" });

  const attempt = await updateStore((database) => {
    const stateHash = hashToken(state);
    const match = database.oauthStates.find((candidate) => candidate.stateHash === stateHash && new Date(candidate.expiresAt) > new Date());
    database.oauthStates = database.oauthStates.filter((candidate) => candidate.stateHash !== stateHash);
    if (!match) throw Object.assign(new Error("Google sign-in state is invalid or expired."), { status: 400, code: "INVALID_OAUTH_STATE" });
    return match;
  });

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: attempt.redirectUri,
      grant_type: "authorization_code",
      code_verifier: attempt.codeVerifier
    })
  });
  const tokens = await tokenResponse.json() as GoogleTokenResponse;
  if (!tokenResponse.ok || !tokens.id_token) {
    throw Object.assign(new Error(tokens.error_description ?? "Google token exchange failed."), {
      status: 401,
      code: "GOOGLE_TOKEN_ERROR",
      details: tokens.error_description ?? tokens.error,
      logMessage: `Google token exchange failed: ${tokens.error ?? `HTTP ${tokenResponse.status}`}.`,
      logContext: { googleError: tokens.error, mode: attempt.mode }
    });
  }

  const identityResponse = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`, { cache: "no-store" });
  const identity = await identityResponse.json() as GoogleIdentity;
  // Name exactly which verification check failed so Google sign-in is debuggable.
  const verificationFailure = !identityResponse.ok
    ? "tokeninfo_request_failed"
    : !identity.sub || !identity.email
      ? "incomplete_identity"
      : identity.email_verified !== "true"
        ? "email_unverified"
        : identity.aud !== clientId
          ? "audience_mismatch"
          : !(identity.iss === "accounts.google.com" || identity.iss === "https://accounts.google.com")
            ? "issuer_mismatch"
            : Number(identity.exp) * 1000 <= Date.now()
              ? "token_expired"
              : identity.nonce !== attempt.nonce
                ? "nonce_mismatch"
                : undefined;
  if (verificationFailure) {
    throw Object.assign(new Error("Google identity verification failed."), {
      status: 401,
      code: "INVALID_GOOGLE_IDENTITY",
      reason: verificationFailure,
      logMessage: `Google identity verification failed: ${verificationFailure}.`,
      logContext: { reason: verificationFailure, mode: attempt.mode }
    });
  }

  const email = identity.email!.toLowerCase();
  const user = await updateStore((database) => {
    const linkedElsewhere = database.users.find((candidate) => candidate.googleSub === identity.sub && candidate.id !== attempt.userId);
    if (attempt.mode === "link" && linkedElsewhere) {
      throw Object.assign(new Error("This Google account is already linked to another TripPlanner account."), {
        status: 409,
        code: "GOOGLE_ACCOUNT_LINKED_ELSEWHERE",
        logMessage: `Google account ${email} is already linked to user ${linkedElsewhere.id}; link attempt by ${attempt.userId} blocked.`,
        logContext: { email, mode: attempt.mode }
      });
    }

    let target = attempt.mode === "link"
      ? database.users.find((candidate) => candidate.id === attempt.userId)
      : database.users.find((candidate) => candidate.googleSub === identity.sub)
        ?? database.users.find((candidate) => candidate.email === email);

    const now = new Date().toISOString();
    if (!target) {
      target = {
        id: randomUUID(),
        email,
        name: identity.name ?? email.split("@")[0],
        image: identity.picture,
        googleSub: identity.sub,
        googleEmail: email,
        createdAt: now,
        updatedAt: now
      };
      database.users.push(target);
      database.profiles.push(profileSchema.parse({
        userId: target.id,
        displayName: target.name,
        avatarUrl: target.image,
        defaultPreferences: {
          interests: [],
          foodPreferences: [],
          accessibilityNeeds: [],
          mustSee: [],
          exclusions: []
        }
      }));
    } else {
      target.googleSub = identity.sub;
      target.googleEmail = email;
      target.image ??= identity.picture;
      target.name ||= identity.name ?? email.split("@")[0];
      target.updatedAt = now;
    }
    return target;
  });

  return { user, returnTo: attempt.returnTo };
};
