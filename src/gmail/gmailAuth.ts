import { updateStore } from "../collaboration/store";
import { hashToken, pkceChallenge, randomToken } from "../auth/crypto";
import { safeReturnPath } from "../auth/safeRedirect";
import { gmailGetProfile } from "./client";

/**
 * Incremental Google authorization for Gmail read access (gmail.readonly),
 * offline, so the app can scan booking-confirmation emails to auto-fill prices
 * and reservation/flight/check-in times. Mirrors the calendar authorization.
 * Read-only: no email is ever modified or stored.
 */

const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

export const createGmailAuthorization = async (origin: string, userId: string, returnToInput: string | null): Promise<string> => {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  if (!clientId) {
    throw Object.assign(new Error("GOOGLE_OAUTH_CLIENT_ID is not configured."), { status: 503, code: "GOOGLE_OAUTH_NOT_CONFIGURED" });
  }
  const redirectUri = process.env.GMAIL_REDIRECT_URI ?? `${origin}/api/gmail/google/callback`;
  const state = randomToken();
  const codeVerifier = randomToken(48);
  const returnTo = safeReturnPath(returnToInput);
  await updateStore((database) => {
    const now = new Date();
    database.gmailOAuthStates = database.gmailOAuthStates.filter((candidate) => new Date(candidate.expiresAt) > now);
    database.gmailOAuthStates.push({
      stateHash: hashToken(state),
      codeVerifier,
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
    scope: GMAIL_SCOPE,
    state,
    code_challenge: pkceChallenge(codeVerifier),
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true"
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${parameters.toString()}`;
};

export const consumeGmailCallback = async (state: string, code: string): Promise<{ returnTo: string }> => {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw Object.assign(new Error("Google OAuth credentials are not configured."), { status: 503 });

  const match = await updateStore((database) => {
    const stateHash = hashToken(state);
    const found = database.gmailOAuthStates.find((candidate) => candidate.stateHash === stateHash && new Date(candidate.expiresAt) > new Date());
    database.gmailOAuthStates = database.gmailOAuthStates.filter((candidate) => candidate.stateHash !== stateHash);
    if (!found) throw Object.assign(new Error("Gmail authorization state is invalid or expired."), { status: 400, code: "INVALID_OAUTH_STATE" });
    return found;
  });

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: match.redirectUri,
      grant_type: "authorization_code",
      code_verifier: match.codeVerifier
    })
  });
  const tokens = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
    error?: string;
  };
  if (!response.ok || !tokens.refresh_token) {
    throw Object.assign(
      new Error(tokens.error_description ?? "Google did not return a refresh token. Re-consent with offline access enabled."),
      { status: 401, code: tokens.error ?? "NO_REFRESH_TOKEN" }
    );
  }

  const googleEmail = tokens.access_token ? await gmailGetProfile(tokens.access_token).then((profile) => profile.emailAddress).catch(() => undefined) : undefined;

  const now = new Date().toISOString();
  await updateStore((database) => {
    const existing = database.gmailConnections.find((connection) => connection.userId === match.userId);
    const record = {
      userId: match.userId,
      refreshToken: tokens.refresh_token as string,
      accessToken: tokens.access_token,
      accessTokenExpiresAt: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000).toISOString(),
      scope: tokens.scope ?? GMAIL_SCOPE,
      googleEmail,
      connectedAt: existing?.connectedAt ?? now,
      updatedAt: now
    };
    if (existing) Object.assign(existing, record);
    else database.gmailConnections.push(record);
  });

  return { returnTo: match.returnTo };
};
