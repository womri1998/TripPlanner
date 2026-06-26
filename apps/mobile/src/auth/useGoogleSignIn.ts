import { useEffect } from "react";
import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";

// Lets the auth popup dismiss and hand control back to the app.
WebBrowser.maybeCompleteAuthSession();

const config = {
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
};

/** True only when at least one Google client ID is configured (else callers hide the button). */
export const googleConfigured = Boolean(config.iosClientId || config.androidClientId || config.webClientId);

export interface GoogleSignIn {
  available: boolean;
  signIn: () => void;
}

/**
 * Wraps expo-auth-session's Google ID-token flow. On success it passes the `id_token` to
 * `onIdToken` (which posts it to `/api/auth/google/native`). `available` is false when no
 * client IDs are configured, so the UI can hide the button and fall back to email/password.
 *
 * Config (EXPO_PUBLIC_GOOGLE_* in apps/mobile/.env) + a matching backend
 * GOOGLE_OAUTH_NATIVE_CLIENT_IDS allowlist are required. Native client IDs need a dev build;
 * the Web client ID works in Expo Go via the AuthSession proxy.
 */
export function useGoogleSignIn(onIdToken: (idToken: string) => void): GoogleSignIn {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest(config);

  useEffect(() => {
    if (response?.type === "success") {
      const idToken = response.params?.id_token;
      if (idToken) onIdToken(idToken);
    }
  }, [response, onIdToken]);

  return {
    available: googleConfigured && Boolean(request),
    signIn: () => {
      void promptAsync();
    }
  };
}
