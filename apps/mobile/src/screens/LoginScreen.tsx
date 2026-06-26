import React, { useCallback, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ApiError } from "@tripplanner/core/api";
import { useApp } from "../state/AppState";
import { useGoogleSignIn } from "../auth/useGoogleSignIn";
import { API_BASE_URL, API_BASE_URL_IS_DEFAULT } from "../config";
import { theme } from "../ui/theme";

type Mode = "signin" | "register";

export const LoginScreen: React.FC = () => {
  const { login, register, loginWithGoogle } = useApp();
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRegister = mode === "register";

  const failure = (err: unknown, fallback: string): string =>
    err instanceof ApiError ? err.message : fallback;

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (isRegister) {
        await register(email.trim(), password, name.trim());
      } else {
        await login(email.trim(), password);
      }
    } catch (err) {
      setError(failure(err, "Couldn't reach the server. Check that the backend is running and EXPO_PUBLIC_API_BASE_URL points at your computer's LAN IP."));
      setBusy(false);
    }
  };

  const onGoogleToken = useCallback(async (idToken: string) => {
    setBusy(true);
    setError(null);
    try {
      await loginWithGoogle(idToken);
    } catch (err) {
      setError(failure(err, "Google sign-in failed."));
      setBusy(false);
    }
  }, [loginWithGoogle]);

  const google = useGoogleSignIn(onGoogleToken);

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.card}>
        <Text style={styles.title}>TripPlanner</Text>
        <Text style={styles.subtitle}>{isRegister ? "Create your account" : "Sign in to your account"}</Text>

        {isRegister ? (
          <TextInput
            style={styles.input}
            placeholder="Name"
            placeholderTextColor={theme.muted}
            autoCapitalize="words"
            value={name}
            onChangeText={setName}
          />
        ) : null}
        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor={theme.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={styles.input}
          placeholder={isRegister ? "Password (12+ characters)" : "Password"}
          placeholderTextColor={theme.muted}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TouchableOpacity style={[styles.button, busy && styles.buttonDisabled]} onPress={submit} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{isRegister ? "Create account" : "Sign in"}</Text>}
        </TouchableOpacity>

        {google.available ? (
          <>
            <View style={styles.dividerRow}>
              <View style={styles.divider} />
              <Text style={styles.dividerText}>or</Text>
              <View style={styles.divider} />
            </View>
            <TouchableOpacity style={[styles.googleButton, busy && styles.buttonDisabled]} onPress={google.signIn} disabled={busy}>
              <Text style={styles.googleText}>Continue with Google</Text>
            </TouchableOpacity>
          </>
        ) : null}

        <TouchableOpacity
          style={styles.toggle}
          onPress={() => {
            setMode(isRegister ? "signin" : "register");
            setError(null);
          }}
          disabled={busy}
        >
          <Text style={styles.toggleText}>
            {isRegister ? "Have an account? Sign in" : "New here? Create an account"}
          </Text>
        </TouchableOpacity>

        <Text style={styles.host}>{API_BASE_URL}</Text>
        {API_BASE_URL_IS_DEFAULT ? (
          <Text style={styles.warn}>
            Using localhost — a physical iPhone needs your computer's LAN IP in EXPO_PUBLIC_API_BASE_URL.
          </Text>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg, justifyContent: "center", padding: 20 },
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 22 },
  title: { color: theme.text, fontSize: 28, fontWeight: "700" },
  subtitle: { color: theme.muted, fontSize: 15, marginTop: 4, marginBottom: 18 },
  input: {
    backgroundColor: theme.bg,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 10,
    color: theme.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    marginBottom: 12
  },
  button: { backgroundColor: theme.accent, borderRadius: 10, paddingVertical: 14, alignItems: "center", marginTop: 4 },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 14 },
  divider: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: theme.border },
  dividerText: { color: theme.muted, fontSize: 13 },
  googleButton: { backgroundColor: theme.bg, borderColor: theme.border, borderWidth: 1, borderRadius: 10, paddingVertical: 13, alignItems: "center" },
  googleText: { color: theme.text, fontSize: 15, fontWeight: "600" },
  error: { color: theme.danger, marginBottom: 10 },
  toggle: { marginTop: 16, alignItems: "center" },
  toggleText: { color: theme.accent, fontSize: 14, fontWeight: "600" },
  host: { color: theme.muted, fontSize: 12, textAlign: "center", marginTop: 16 },
  warn: { color: theme.danger, fontSize: 12, textAlign: "center", marginTop: 6 }
});
