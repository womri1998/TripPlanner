/**
 * Human-readable explanations for error codes.
 *
 * The raw `code` (e.g. `LLM_FAILURE`) and a terse message are not enough for a
 * maintainer to act. Every logged error is enriched with a plain-English
 * `title`, an `explanation` of what actually happened, and a `hint` describing
 * what to check — so the dashboard reads like a runbook, not a stack of codes.
 */

export interface ErrorExplanation {
  title: string;
  explanation: string;
  hint: string;
}

const CATALOG: Record<string, ErrorExplanation> = {
  // --- Authentication & session -------------------------------------------
  UNAUTHENTICATED: {
    title: "Not signed in",
    explanation: "The request needed a logged-in user but carried no valid session cookie.",
    hint: "The session likely expired or the visitor never logged in. Expected for anonymous traffic."
  },
  INVALID_CREDENTIALS: {
    title: "Local sign-in failed",
    explanation: "An email/password sign-in was rejected.",
    hint: "context.reason says which: USER_NOT_FOUND (no such account), WRONG_PASSWORD, or NO_LOCAL_PASSWORD (a Google-only account with no password set)."
  },
  RATE_LIMITED: {
    title: "Too many attempts",
    explanation: "One identity exceeded the allowed attempts inside the rate-limit window.",
    hint: "context.retryAfterSeconds shows the cooldown. Repeated hits from one email/IP can indicate a brute-force attempt."
  },
  EMAIL_TAKEN: {
    title: "Email already registered",
    explanation: "Registration used an email that already has an account.",
    hint: "Steer the visitor to sign in (or link Google) instead of registering again."
  },
  INVALID_EMAIL: {
    title: "Invalid email",
    explanation: "The email failed format validation during registration.",
    hint: "Client-side validation should catch this first; a server hit suggests a direct/scripted request."
  },
  WEAK_PASSWORD: {
    title: "Password too short",
    explanation: "The password was under the 12-character minimum.",
    hint: "Expected, low-severity input validation."
  },
  INVALID_NAME: {
    title: "Invalid name",
    explanation: "The display name was under 2 characters during registration.",
    hint: "Expected, low-severity input validation."
  },
  ADMIN_REQUIRED: {
    title: "Admin access denied",
    explanation: "A telemetry/admin endpoint was hit without authorization.",
    hint: "Sign in with an ADMIN_EMAILS account, or send a valid x-admin-token header (the token is no longer accepted as a query param)."
  },
  ADMIN_NOT_CONFIGURED: {
    title: "Admin dashboard disabled",
    explanation: "An admin endpoint was hit but no admin mechanism is configured, so access fails closed.",
    hint: "Set ADMIN_EMAILS or ADMIN_API_TOKEN to enable the dashboard. (It is never auto-opened, even in development.)"
  },
  INVALID_ORIGIN: {
    title: "Cross-origin request blocked",
    explanation: "A state-changing request's Origin/Referer didn't match this origin, or both headers were absent (CSRF guard).",
    hint: "If legitimate, check the deploying origin/proxy headers and that the caller sends an Origin header; otherwise this is a blocked CSRF attempt."
  },

  // --- Google OAuth --------------------------------------------------------
  GOOGLE_OAUTH_NOT_CONFIGURED: {
    title: "Google sign-in not configured",
    explanation: "Google OAuth was attempted but the client credentials are missing.",
    hint: "Set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and the redirect URI in .env.local."
  },
  INVALID_OAUTH_STATE: {
    title: "OAuth state invalid or expired",
    explanation: "The callback's state token was missing, already used, or older than 10 minutes.",
    hint: "Usually a stale, replayed, or bookmarked callback. Ask the user to start sign-in again."
  },
  GOOGLE_TOKEN_ERROR: {
    title: "Google token exchange failed",
    explanation: "Google rejected the authorization-code → token exchange.",
    hint: "details/context.googleError carry Google's reason: invalid_grant (code reused/expired), redirect_uri_mismatch, or invalid_client (bad secret)."
  },
  INVALID_GOOGLE_IDENTITY: {
    title: "Google identity verification failed",
    explanation: "The ID token came back but failed one of our verification checks.",
    hint: "context.reason names the failed check: email_unverified, nonce_mismatch, audience_mismatch, issuer_mismatch, or token_expired."
  },
  GOOGLE_ACCOUNT_LINKED_ELSEWHERE: {
    title: "Google account already linked",
    explanation: "The Google account is already linked to a different TripPlanner account.",
    hint: "The user must unlink it from the other account first, or sign in to that account."
  },

  // --- Upstream APIs: Maps / Places / LLM ---------------------------------
  MISSING_API_KEY: {
    title: "Upstream API key missing",
    explanation: "A required third-party API key is not configured, so the call could not be made.",
    hint: "details names the key: GOOGLE_MAPS_SERVER_API_KEY (Places/Routes), OPENAI_API_KEY, or GEMINI_API_KEY."
  },
  API_FAILURE: {
    title: "Third-party API error",
    explanation: "Google Places, Google Routes, or the events provider returned an error or was unreachable.",
    hint: "details carries the upstream message — commonly REQUEST_DENIED (key restrictions/billing), quota exceeded, or a network timeout."
  },
  ROUTE_UNAVAILABLE: {
    title: "Route not available",
    explanation: "Google Routes could not produce a route for a segment.",
    hint: "Usually missing or zero coordinates, or an unsupported travel mode. Normally a soft, per-segment warning."
  },
  NO_PLACE_FOUND: {
    title: "No matching place",
    explanation: "Google Places returned no verified match for a search query.",
    hint: "Expected for vague queries; the planner repair pass tries to replace it. Not a server fault."
  },
  AMBIGUOUS_PLACE_RESULT: {
    title: "Ambiguous place result",
    explanation: "Multiple plausible places matched and none was clearly best.",
    hint: "Expected; the itinerary surfaces this as a warning."
  },
  PHOTO_UNAVAILABLE: {
    title: "Photo unavailable",
    explanation: "A Google Places photo resource could not be fetched.",
    hint: "Often an expired photo name or key restriction on the photo endpoint."
  },
  LLM_FAILURE: {
    title: "AI provider failed",
    explanation: "The configured LLM (OpenAI/Gemini) failed or rejected a planning, consultation, or refinement request.",
    hint: "details carries the provider error. Check the model id, API key, quota/billing, and provider status."
  },
  STRUCTURED_OUTPUT_INVALID: {
    title: "AI returned no valid structure",
    explanation: "The LLM responded but produced no parseable structured output.",
    hint: "The model may have refused or emitted malformed JSON. Check the prompt, the response schema, and the model."
  },
  INVALID_CONFIGURATION: {
    title: "Invalid provider configuration",
    explanation: "A provider was selected but its configuration is invalid.",
    hint: "Re-check the relevant *_PROVIDER and key environment variables."
  },

  // --- Generic -------------------------------------------------------------
  VALIDATION_ERROR: {
    title: "Request/response validation failed",
    explanation: "The request body or a generated response did not match its schema.",
    hint: "details/context carry the specific Zod field errors."
  },
  INTERNAL_ERROR: {
    title: "Unexpected server error",
    explanation: "An error reached the handler without a specific code.",
    hint: "Inspect the stack trace; this usually points to an unhandled edge case or a bug."
  }
};

const fallbackForStatus = (status?: number): ErrorExplanation => {
  if (status === undefined) {
    return { title: "Error", explanation: "An error was logged.", hint: "Inspect the message, context, and stack trace." };
  }
  if (status === 401 || status === 403) {
    return { title: "Access denied", explanation: `The request was rejected with HTTP ${status}.`, hint: "An authentication or authorization check failed." };
  }
  if (status === 429) {
    return { title: "Rate limited", explanation: "The request was throttled.", hint: "The caller is sending too many requests." };
  }
  if (status >= 500) {
    return { title: "Server error", explanation: `The server failed with HTTP ${status}.`, hint: "Inspect the stack trace and any upstream details." };
  }
  if (status >= 400) {
    return { title: "Bad request", explanation: `The request was rejected with HTTP ${status}.`, hint: "Likely invalid input; check the request body." };
  }
  return { title: "Error", explanation: `An error was logged (HTTP ${status}).`, hint: "Inspect the message and context." };
};

/** Resolve a human-readable explanation for an error code (with status fallback). */
export const describeError = (code: string | undefined, status?: number): ErrorExplanation =>
  (code && CATALOG[code]) || fallbackForStatus(status);
