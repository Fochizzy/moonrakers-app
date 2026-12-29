import React, { useEffect, useRef, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";

import { desktopLayout } from "@/components/web/desktopLayout";
import ActionButton from "@/components/ui/ActionButton";
import PageShell from "@/components/ui/PageShell";
import { FlightCardLinks } from "@/components/analytics/FlightCardGallery";
import Text from "@/components/ui/Text";
import {
  clearRememberedLogin,
  readRememberedLogin,
  writeRememberedLogin,
} from "@/lib/auth/rememberedLogin";
import { clearPendingAuthIntent } from "@/lib/auth/pendingAuthIntent";
import {
  buildSupabaseRedirectUrl,
  formatSupabaseConfigError,
  supabase,
} from "@/lib/supabase";
import { useStore } from "@/store/useStore";
import { APP_ROUTES, buildHomeRoute } from "@/utils/appRoutes";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
type ActiveAction = "login" | "resend" | "reset" | null;
const APP_ICON = require("@/assets/icon.display.png");

function formatAuthMessage(error: unknown) {
  const message = formatSupabaseConfigError(error);

  if (message.toLowerCase() === "invalid login credentials") {
    return "Invalid credentials. If you never confirmed your account, resend the confirmation email below.";
  }

  return message;
}

export default function LoginScreen() {
  const router = useRouter();
  const clearAuthState = useStore((state) => state.clearAuthState);
  const setPasswordRecoveryPending = useStore(
    (state) => state.setPasswordRecoveryPending,
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [activeAction, setActiveAction] = useState<ActiveAction>(null);
  const [message, setMessage] = useState<string | null>(null);
  const passwordInputRef = useRef<TextInput>(null);

  const normalizedEmail = email.trim();
  const busy = activeAction !== null;
  const canSubmit = normalizedEmail.length > 0 && password.trim().length > 0;
  const canSendEmail = normalizedEmail.length > 0;

  useEffect(() => {
    let active = true;
    let keptSession = false;

    async function ensureLoggedOutForLoginScreen() {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (!active) {
          return;
        }

        if (error) {
          return;
        }

        if (!data.session?.user?.id) {
          await clearPendingAuthIntent();
          setPasswordRecoveryPending(false);
          clearAuthState();
          return;
        }

        // On the web /login is an ordinary URL, so a signed-in player can land
        // here from a bookmark, a second tab or a restored tab. signOut()
        // defaults to the global scope and would revoke every device's session,
        // the Android app's included, so send them home instead.
        if (Platform.OS === "web") {
          keptSession = true;
          router.replace(buildHomeRoute("launch"));
          return;
        }

        await supabase.auth.signOut();
      } catch {
        // Best effort. The root auth listener will reconcile any remaining state.
      } finally {
        if (active && !keptSession) {
          await clearPendingAuthIntent();
          setPasswordRecoveryPending(false);
          clearAuthState();
        }
      }
    }

    void ensureLoggedOutForLoginScreen();

    return () => {
      active = false;
    };
  }, [clearAuthState, router, setPasswordRecoveryPending]);

  useEffect(() => {
    let active = true;

    async function hydrateRememberedLogin() {
      try {
        const rememberedLogin = await readRememberedLogin();

        if (!active || !rememberedLogin) {
          return;
        }

        setEmail(rememberedLogin.email);
        setPassword(rememberedLogin.password);
        setRememberMe(true);
      } catch (error) {
        console.warn("Failed to load remembered login.", error);
      }
    }

    void hydrateRememberedLogin();

    return () => {
      active = false;
    };
  }, []);

  async function handleRememberMeToggle() {
    const nextValue = !rememberMe;

    setRememberMe(nextValue);

    if (!nextValue) {
      try {
        await clearRememberedLogin();
      } catch (error) {
        console.warn("Failed to clear remembered login.", error);
      }
    }
  }

  async function handleLogin() {
    if (!canSubmit || busy) {
      return;
    }

    setActiveAction("login");
    setMessage(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        setMessage(formatAuthMessage(error));
        setActiveAction(null);
        return;
      }

      try {
        if (rememberMe) {
          await writeRememberedLogin({
            email: normalizedEmail,
            password,
          });
        } else {
          await clearRememberedLogin();
        }
      } catch (storageError) {
        console.warn("Failed to update remembered login.", storageError);
      }

      setPasswordRecoveryPending(false);
      await clearPendingAuthIntent();
      setActiveAction(null);
      router.replace(buildHomeRoute("launch"));
    } catch (error) {
      setMessage(formatAuthMessage(error));
      setActiveAction(null);
    }
  }

  async function handleResendConfirmation() {
    if (!canSendEmail || busy) {
      return;
    }

    setActiveAction("resend");
    setMessage(null);

    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: normalizedEmail,
        options: {
          emailRedirectTo: buildSupabaseRedirectUrl("moonrakers", {
            type: "email",
          }),
        },
      });

      if (error) {
        throw error;
      }

      setMessage("Confirmation email sent. Open it on this device to finish signing in.");
    } catch (error) {
      setMessage(formatAuthMessage(error));
    } finally {
      setActiveAction(null);
    }
  }

  async function handleResetPassword() {
    if (!canSendEmail || busy) {
      return;
    }

    setActiveAction("reset");
    setMessage(null);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        normalizedEmail,
        {
          redirectTo: buildSupabaseRedirectUrl("moonrakers", {
            type: "recovery",
          }),
        },
      );

      if (error) {
        throw error;
      }

      setPasswordRecoveryPending(false);
      await clearPendingAuthIntent();
      setMessage("Password reset email sent. Open it on this device to choose a new password.");
    } catch (error) {
      setMessage(formatAuthMessage(error));
      setPasswordRecoveryPending(false);
      await clearPendingAuthIntent();
    } finally {
      setActiveAction(null);
    }
  }

  return (
    <PageShell
      preset="authHero"
      density="compact"
      // A browser window can be shorter than any phone screen (landscape, an
      // open keyboard, toolbars), so on web the form scrolls instead of being
      // cut off. It still centers whenever it fits.
      viewport={Platform.OS === "web" ? "scroll" : "fit"}
      edges={["top", "left", "right", "bottom"]}
      contentContainerStyle={styles.pageContent}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.keyboard}
      >
        <View {...desktopLayout("account")} style={styles.stack}>
          <View style={styles.brandIconWrap}>
            <Image source={APP_ICON} style={styles.brandIcon} resizeMode="cover" />
          </View>

          <View
            style={[
              styles.panel,
              {
                backgroundColor: "rgba(4,10,24,0.8)",
                borderColor: "rgba(96,165,250,0.16)",
              },
            ]}
          >
            <View style={styles.copy}>
              <Text style={styles.title}>Log in</Text>
              <Text style={styles.subtitle}>Use your account.</Text>
              <Text style={styles.explainer}>One registered host can launch a table</Text>
            </View>
            <FlightCardLinks publicGuide />

            <TextInput
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="Email"
              placeholderTextColor={themePalette.slate[500]}
              returnKeyType="next"
              style={[
                styles.input,
                {
                  backgroundColor: "rgba(15,25,48,0.72)",
                  borderColor: "rgba(59,130,246,0.24)",
                  color: themeColors.text.primary,
                },
              ]}
              submitBehavior="submit"
              textContentType="emailAddress"
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => passwordInputRef.current?.focus()}
            />

            <View
              style={[
                styles.passwordField,
                {
                  backgroundColor: "rgba(15,25,48,0.72)",
                  borderColor: "rgba(59,130,246,0.24)",
                },
              ]}
            >
              <TextInput
                ref={passwordInputRef}
                autoCapitalize="none"
                autoComplete="current-password"
                autoCorrect={false}
                placeholder="Password"
                placeholderTextColor={themePalette.slate[500]}
                returnKeyType="go"
                secureTextEntry={!passwordVisible}
                style={[
                  styles.passwordInput,
                  {
                    color: themeColors.text.primary,
                  },
                ]}
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={handleLogin}
              />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
                hitSlop={8}
                onPress={() => setPasswordVisible((current) => !current)}
                style={({ pressed }) => [
                  styles.passwordToggle,
                  {
                    opacity: pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons
                  name={passwordVisible ? "eye-off" : "eye"}
                  size={20}
                  color={themePalette.slate[300]}
                />
              </Pressable>
            </View>

            {/* Browsers save logins in their own password manager, and
                rememberedLogin deliberately stores nothing on web (no
                passwords in localStorage), so the toggle would do nothing. */}
            {Platform.OS !== "web" ? (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rememberMe }}
                onPress={() => {
                  void handleRememberMeToggle();
                }}
                style={({ pressed }) => [
                  styles.rememberRow,
                  {
                    opacity: pressed ? 0.86 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.checkbox,
                    rememberMe
                      ? {
                          backgroundColor: "rgba(114,170,211,0.76)",
                          borderColor: "rgba(147,197,253,0.52)",
                        }
                      : {
                          backgroundColor: "rgba(15,25,48,0.4)",
                          borderColor: "rgba(59,130,246,0.24)",
                        },
                  ]}
                >
                  {rememberMe ? <View style={styles.checkboxInner} /> : null}
                </View>
                <Text style={styles.rememberText}>Remember me</Text>
              </Pressable>
            ) : null}

            {message ? (
              <Text
                style={[
                  styles.message,
                  {
                    color: themePalette.slate[200],
                  },
                ]}
              >
                {message}
              </Text>
            ) : null}

            <View style={styles.actions}>
              <ActionButton
                title={activeAction === "login" ? "Logging in..." : "Log in"}
                disabled={!canSubmit || busy}
                onPress={handleLogin}
                style={styles.loginPrimaryButton}
              />

              <ActionButton
                title="Create account"
                variant="secondary"
                disabled={busy}
                onPress={() => router.push(APP_ROUTES.register)}
              />

              <View style={styles.emailLinks}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canSendEmail || busy }}
                  disabled={!canSendEmail || busy}
                  hitSlop={8}
                  onPress={handleResetPassword}
                >
                  <Text
                    style={[
                      styles.emailLinkText,
                      (!canSendEmail || busy) && styles.emailLinkTextDisabled,
                    ]}
                  >
                    {activeAction === "reset" ? "Sending..." : "Reset password email"}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canSendEmail || busy }}
                  disabled={!canSendEmail || busy}
                  hitSlop={8}
                  onPress={handleResendConfirmation}
                >
                  <Text
                    style={[
                      styles.emailLinkText,
                      (!canSendEmail || busy) && styles.emailLinkTextDisabled,
                    ]}
                  >
                    {activeAction === "resend" ? "Sending..." : "Resend confirmation email"}
                  </Text>
                </Pressable>
              </View>
              {!canSendEmail ? (
                <Text style={styles.emailLinkHint}>Enter your email above to use these.</Text>
              ) : null}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </PageShell>
  );
}

const styles = StyleSheet.create({
  pageContent: {
    flex: 1,
    justifyContent: "center",
  },
  keyboard: {
    flex: 1,
    justifyContent: "center",
  },
  stack: {
    gap: 14,
  },
  brandIconWrap: {
    alignItems: "center",
  },
  brandIcon: {
    width: 100,
    height: 100,
    borderRadius: 28,
    shadowColor: themePalette.ink[950],
    shadowOpacity: 0.34,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  panel: {
    borderRadius: 30,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 12,
    shadowColor: themePalette.ink[950],
    shadowOpacity: 0.32,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  copy: {
    gap: 8,
    paddingRight: 8,
  },
  title: {
    fontSize: 32,
    lineHeight: 43,
    fontWeight: "800",
    color: themeColors.text.primary,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: themePalette.slate[100],
  },
  explainer: {
    fontSize: 12,
    lineHeight: 17,
    color: themeColors.text.subtle,
    fontWeight: "600",
  },
  input: {
    minHeight: 58,
    borderRadius: 18,
    paddingHorizontal: 16,
    borderWidth: 1,
    fontSize: 16,
  },
  passwordField: {
    minHeight: 58,
    borderRadius: 18,
    paddingLeft: 16,
    paddingRight: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  passwordInput: {
    flex: 1,
    minHeight: 56,
    fontSize: 16,
    paddingRight: 10,
  },
  passwordToggle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    fontSize: 14,
    lineHeight: 18,
  },
  rememberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    alignSelf: "flex-start",
    paddingVertical: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxInner: {
    width: 10,
    height: 10,
    borderRadius: 3,
    backgroundColor: themePalette.ink[600],
  },
  rememberText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    color: themePalette.slate[100],
  },
  emailLinks: {
    alignItems: "center",
    gap: 10,
    paddingTop: 4,
  },
  emailLinkText: {
    color: themeColors.text.label,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  emailLinkTextDisabled: {
    color: themeColors.text.muted,
  },
  emailLinkHint: {
    color: themeColors.text.muted,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
  },
  actions: {
    gap: 10,
    marginTop: 2,
  },
  loginPrimaryButton: {
    minHeight: 58,
  },
});
