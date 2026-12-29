import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";

import { desktopLayout } from "@/components/web/desktopLayout";
import ActionButton from "@/components/ui/ActionButton";
import AppHeader from "@/components/ui/AppHeader";
import ProfileAppearancePicker from "@/components/player/ProfileAppearancePicker";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {
  buildSavedAuthProfile,
  getImmediateProfileUserId,
} from "@/lib/auth/registerFlow";
import { clearPendingAuthIntent } from "@/lib/auth/pendingAuthIntent";
import { loadHydratedCloudState } from "@/lib/cloud/loadHydratedCloudState";
import {
  claimGuestProfile,
  isValidPlayerPasscode,
  isValidPlayerUsername,
} from "@/lib/cloud/playerAccess";
import { useClaimableGuest } from "@/lib/cloud/useClaimableGuest";
import { useNameAvailability } from "@/lib/cloud/useNameAvailability";
import { isDeletedAtColumnMissingError } from "@/lib/cloud/profileSoftDeleteCompat";
import {
  buildSupabaseRedirectUrl,
  formatSupabaseConfigError,
  supabase,
} from "@/lib/supabase";
import { useStore } from "@/store/useStore";
import { useTheme } from "@/theme";
import { APP_ROUTES, buildHomeRoute } from "@/utils/appRoutes";
import { type CardColor } from "@/utils/cardAssignment";
import {
  buildProfileAppearanceSavePayload,
  normalizePreferredProfileColor,
  resolveAssignedCardArtIndexForProfile,
} from "@/utils/profileAppearance";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
function normalizePlayerName(value: string) {
  return value.trim();
}

type ProfileMode = "new-player" | "claim-guest";

const PROFILE_MODE_ITEMS = [
  { key: "new-player" as ProfileMode, label: "New player" },
  { key: "claim-guest" as ProfileMode, label: "Claim guest" },
];

export default function RegisterScreen() {
  const router = useRouter();
  const theme = useTheme();
  const authProfile = useStore((state) => state.authProfile);
  const authSession = useStore((state) => state.authSession);
  const setPasswordRecoveryPending = useStore(
    (state) => state.setPasswordRecoveryPending,
  );
  const setAuthProfile = useStore((state) => state.setAuthProfile);
  const setAuthSession = useStore((state) => state.setAuthSession);
  const hydrateCloudSnapshot = useStore((state) => state.hydrateCloudSnapshot);
  const upsertRegisteredProfile = useStore((state) => state.upsertRegisteredProfile);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [playerName, setPlayerName] = useState(authProfile?.player_name ?? "");
  const [guestPasscode, setGuestPasscode] = useState("");
  const [profileMode, setProfileMode] = useState<ProfileMode>("new-player");
  const [favoriteColor, setFavoriteColor] = useState<CardColor | null>(
    normalizePreferredProfileColor(authProfile?.favorite_color),
  );
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const playerNameInputRef = useRef<TextInput>(null);
  const guestPasscodeInputRef = useRef<TextInput>(null);

  const needsProfileOnly =
    Boolean(authSession?.user?.id) && !authProfile?.player_name;

  // Finish Profile picks a brand-new username too, so it gets the same check
  // as Create Account: the signed-in user has no name yet to collide with.
  const nameAvailability = useNameAvailability(
    profileMode === "new-player" ? playerName : "",
  );

  const guestLookup = useClaimableGuest(
    profileMode === "claim-guest" ? playerName : "",
  );
  const guestLookupStatus = guestLookup.status;

  const canSubmit = useMemo(() => {
    const normalizedPlayerName = normalizePlayerName(playerName);

    if (!isValidPlayerUsername(normalizedPlayerName)) {
      return false;
    }

    if (profileMode === "claim-guest") {
      if (!isValidPlayerPasscode(guestPasscode)) {
        return false;
      }

      // Nothing is committed to a guest the server says does not exist, or to
      // one it is still looking up. A lookup that failed is not an answer: the
      // claim checks the passcode itself, so it is let through rather than
      // leaving a disabled button with nothing to explain it.
      if (guestLookupStatus !== "found" && guestLookupStatus !== "error") {
        return false;
      }
    }

    if (profileMode === "new-player" && nameAvailability === "taken") {
      return false;
    }

    if (profileMode === "new-player" && !favoriteColor) {
      return false;
    }

    return needsProfileOnly || (email.trim().length > 0 && password.trim().length >= 6);
  }, [
    email,
    favoriteColor,
    guestLookupStatus,
    guestPasscode,
    nameAvailability,
    needsProfileOnly,
    password,
    playerName,
    profileMode,
  ]);

  const assignedCardArtIndex = useMemo(
    () =>
      resolveAssignedCardArtIndexForProfile({
        favoriteColor,
        assignedCardArtIndex: null,
      }),
    [favoriteColor],
  );

  async function saveProfile(
    userId: string,
    nextFavoriteColor: CardColor,
    nextAssignedCardArtIndex: number | null,
  ) {
    const payload = buildProfileAppearanceSavePayload({
      playerName,
      displayName: null,
      favoriteColor: nextFavoriteColor,
      assignedCardArtIndex: nextAssignedCardArtIndex,
    });

    let { error } = await supabase.from("profiles").upsert(
      {
        id: userId,
        deleted_at: null,
        ...payload,
      },
      {
        onConflict: "id",
      },
    );

    if (isDeletedAtColumnMissingError(error)) {
      ({ error } = await supabase.from("profiles").upsert(
        {
          id: userId,
          ...payload,
        },
        {
          onConflict: "id",
        },
      ));
    }

    if (error) {
      throw error;
    }
  }

  async function handleRegister() {
    if (!canSubmit || submitting) {
      return;
    }

    setSubmitting(true);
    setMessage(null);

    try {
      if (profileMode === "new-player" && !favoriteColor) {
        setMessage("Choose a preferred color first.");
        return;
      }

      if (needsProfileOnly && authSession?.user?.id) {
        if (profileMode === "claim-guest") {
          await claimGuestProfile({
            username: playerName,
            passcode: guestPasscode,
          });
          const hydratedSnapshot = await loadHydratedCloudState(authSession);
          hydrateCloudSnapshot(hydratedSnapshot);
          setPasswordRecoveryPending(false);
          await clearPendingAuthIntent();
          router.replace(buildHomeRoute("launch"));
          return;
        }

        if (!favoriteColor) return;
        await saveProfile(authSession.user.id, favoriteColor, assignedCardArtIndex);
        const savedProfile = buildSavedAuthProfile(
          authSession.user.id,
          playerName,
          "",
          favoriteColor,
          assignedCardArtIndex,
        );
        const savedRegisteredProfile = {
          id: authSession.user.id,
          name: normalizePlayerName(playerName),
          color: favoriteColor,
          assignedCardArtIndex,
          hasSavedGames: false,
        };

        try {
          const hydratedSnapshot = await loadHydratedCloudState(authSession);
          hydrateCloudSnapshot(hydratedSnapshot);
        } catch {
          setAuthProfile(savedProfile);
          upsertRegisteredProfile(savedRegisteredProfile);
        }

        setPasswordRecoveryPending(false);
        await clearPendingAuthIntent();
        router.replace({
          pathname: APP_ROUTES.roster,
          params: {
            tab: "players",
            profileSetup: "1",
          },
        });
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: buildSupabaseRedirectUrl("moonrakers", {
            type: "email",
          }),
          data: {
            ...(profileMode === "new-player"
              ? {
                  player_name: normalizePlayerName(playerName),
                  favorite_color: favoriteColor,
                  assigned_card_art_index: assignedCardArtIndex ?? undefined,
                }
              : {}),
          },
        },
      });

      if (error) {
        throw error;
      }

      const userId = getImmediateProfileUserId(data);

      if (userId) {
        const nextSession = {
          user: {
            id: userId,
            email: data.session?.user?.email ?? email.trim(),
          },
        };
        setAuthSession(nextSession);

        if (profileMode === "claim-guest") {
          await claimGuestProfile({
            username: playerName,
            passcode: guestPasscode,
          });
          const hydratedSnapshot = await loadHydratedCloudState(nextSession);
          hydrateCloudSnapshot(hydratedSnapshot);
          setPasswordRecoveryPending(false);
          await clearPendingAuthIntent();
          router.replace(buildHomeRoute("launch"));
          return;
        }

        if (!favoriteColor) return;
        await saveProfile(userId, favoriteColor, assignedCardArtIndex);
        setAuthProfile(
          buildSavedAuthProfile(
            userId,
            playerName,
            "",
            favoriteColor,
            assignedCardArtIndex,
          ),
        );
        upsertRegisteredProfile({
          id: userId,
          name: normalizePlayerName(playerName),
          color: favoriteColor,
          assignedCardArtIndex,
          hasSavedGames: false,
        });
        setPasswordRecoveryPending(false);
        await clearPendingAuthIntent();
        router.replace(buildHomeRoute("launch"));
        return;
      }

      setMessage(
        profileMode === "claim-guest"
          ? "Account created. Check your email, then log in and claim the guest with its username and passcode."
          : "Account created. Check your email, then log in to finish profile setup.",
      );
    } catch (error) {
      setMessage(formatSupabaseConfigError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageShell
      preset="authHero"
      density="compact"
      // Scrolls on web too, where the window can be shorter than the form;
      // the fit styles below still center it whenever it fits.
      viewport={needsProfileOnly || Platform.OS === "web" ? "scroll" : "fit"}
      edges={["top", "left", "right", "bottom"]}
      contentContainerStyle={
        needsProfileOnly ? styles.pageContentScroll : styles.pageContentFit
      }
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={needsProfileOnly ? styles.keyboardScroll : styles.keyboardFit}
      >
        <View {...desktopLayout("account")} style={styles.stack}>
          <AppHeader
            eyebrow="Moonraker's Analytics"
            title={needsProfileOnly ? "Finish Profile" : "Create Account"}
            identity="emblem"
            size="compact"
            variant="compact"
          />

          <SectionCard
            eyebrow={needsProfileOnly ? "Commander Profile" : "Account Setup"}
            title={
              profileMode === "claim-guest"
                ? "Claim guest profile"
                : needsProfileOnly
                  ? "Finish profile"
                  : "Create account"
            }
          >
            <SegmentedControl
              items={PROFILE_MODE_ITEMS}
              value={profileMode}
              onChange={(nextMode) => {
                setProfileMode(nextMode);
                setMessage(null);
              }}
            />
            {!needsProfileOnly ? (
              <>
                <TextInput
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  keyboardType="email-address"
                  placeholder="Email"
                  placeholderTextColor={theme.colors.text.muted}
                  returnKeyType="next"
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.colors.surface.alloy,
                      borderColor: theme.colors.border.subtle,
                      color: theme.colors.text.primary,
                    },
                  ]}
                  submitBehavior="submit"
                  textContentType="emailAddress"
                  value={email}
                  onChangeText={setEmail}
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                />

                <TextInput
                  ref={passwordInputRef}
                  autoCapitalize="none"
                  autoComplete="new-password"
                  autoCorrect={false}
                  placeholder="Password (6+ characters)"
                  placeholderTextColor={theme.colors.text.muted}
                  returnKeyType="next"
                  secureTextEntry
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.colors.surface.alloy,
                      borderColor: theme.colors.border.subtle,
                      color: theme.colors.text.primary,
                    },
                  ]}
                  submitBehavior="submit"
                  value={password}
                  onChangeText={setPassword}
                  onSubmitEditing={() => playerNameInputRef.current?.focus()}
                />
              </>
            ) : null}

            {/* A new player picks a color next, so return just closes the
                keyboard; claiming a guest moves on to its passcode. */}
            <TextInput
              ref={playerNameInputRef}
              autoCapitalize="none"
              autoComplete={Platform.OS === "web" ? (profileMode === "claim-guest" ? "off" : "nickname") : undefined}
              autoCorrect={false}
              placeholder={
                profileMode === "claim-guest" ? "Guest username" : "Username"
              }
              placeholderTextColor={theme.colors.text.muted}
              returnKeyType={profileMode === "claim-guest" ? "next" : "done"}
              style={[
                styles.input,
                {
                  backgroundColor: theme.colors.surface.alloy,
                  borderColor: theme.colors.border.subtle,
                  color: theme.colors.text.primary,
                },
              ]}
              submitBehavior={
                profileMode === "claim-guest" ? "submit" : "blurAndSubmit"
              }
              value={playerName}
              onChangeText={setPlayerName}
              onSubmitEditing={
                profileMode === "claim-guest"
                  ? () => guestPasscodeInputRef.current?.focus()
                  : undefined
              }
            />

            {profileMode === "claim-guest" ? (
              guestLookup.status === "checking" ? (
                <Text style={[styles.note, { color: theme.colors.text.muted }]}>
                  Looking for that guest…
                </Text>
              ) : guestLookup.status === "missing" ? (
                <Text style={[styles.note, styles.noteWarn]}>
                  No unclaimed guest called {playerName.trim()}. Check the spelling
                  with the host who created it.
                </Text>
              ) : guestLookup.status === "error" ? (
                <Text style={[styles.note, { color: theme.colors.text.muted }]}>
                  Could not check that guest just now. You can still claim it
                  with its passcode.
                </Text>
              ) : guestLookup.status === "found" ? (
                <View style={styles.previewCard}>
                  <Text style={styles.previewTitle}>{guestLookup.guest.username}</Text>
                  <Text style={[styles.note, { color: theme.colors.text.secondary }]}>
                    {guestLookup.guest.gamesPlayed === 0
                      ? "No games played yet."
                      : `${guestLookup.guest.gamesPlayed} game${
                          guestLookup.guest.gamesPlayed === 1 ? "" : "s"
                        } will move to this account. This cannot be undone.`}
                  </Text>
                </View>
              ) : null
            ) : nameAvailability === "taken" ? (
              <Text style={[styles.note, styles.noteWarn]}>
                {playerName.trim()} is already taken.
              </Text>
            ) : nameAvailability === "free" ? (
              <Text style={[styles.note, styles.noteOk]}>
                {playerName.trim()} is free.
              </Text>
            ) : null}

            {profileMode === "claim-guest" ? (
              <>
                {/* The guest's passcode, not this account's password, so
                    autofill should leave it alone. */}
                <TextInput
                  ref={guestPasscodeInputRef}
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect={false}
                  placeholder="Guest passcode"
                  placeholderTextColor={theme.colors.text.muted}
                  returnKeyType="go"
                  secureTextEntry
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.colors.surface.alloy,
                      borderColor: theme.colors.border.subtle,
                      color: theme.colors.text.primary,
                    },
                  ]}
                  value={guestPasscode}
                  onChangeText={setGuestPasscode}
                  onSubmitEditing={handleRegister}
                />
                <Text style={styles.message}>
                  The guest's games, stats, color, and card art move with the profile.
                  Your signed-in email becomes its account login.
                </Text>
              </>
            ) : (
              <ProfileAppearancePicker
                title="Color"
                subtitle="Card matches color."
                favoriteColor={favoriteColor}
                assignedCardArtIndex={assignedCardArtIndex}
                onSelectFavoriteColor={setFavoriteColor}
                allowCardSelection={false}
                autoAssignHint="Card matches color."
              />
            )}

            {message ? (
              <Text
                style={[
                  styles.message,
                  {
                    color: theme.colors.text.secondary,
                  },
                ]}
              >
                {message}
              </Text>
            ) : null}

            <View style={styles.actions}>
              <ActionButton
                disabled={!canSubmit || submitting}
                onPress={handleRegister}
                title={
                  submitting
                    ? profileMode === "claim-guest"
                      ? "Claiming Guest..."
                      : needsProfileOnly
                        ? "Saving Profile..."
                      : "Creating Account..."
                    : profileMode === "claim-guest"
                      ? "Claim Guest"
                      : needsProfileOnly
                        ? "Save Profile"
                      : "Create Account"
                }
                icon={
                  submitting ? (
                    <ActivityIndicator color={theme.colors.text.onAccent} size="small" />
                  ) : undefined
                }
              />

              {!needsProfileOnly ? (
                <ActionButton
                  variant="ghost"
                  onPress={() => router.push(APP_ROUTES.login)}
                  title="Back to Login"
                />
              ) : null}
            </View>
          </SectionCard>
        </View>
      </KeyboardAvoidingView>
    </PageShell>
  );
}

const styles = StyleSheet.create({
  note: {
    fontSize: 12,
    lineHeight: 17,
  },
  noteWarn: {
    color: themePalette.red[300],
  },
  noteOk: {
    color: themePalette.green[300],
  },
  previewCard: {
    gap: 4,
    borderRadius: 14,
    padding: 12,
    backgroundColor: "rgba(103,232,249,0.10)",
    borderWidth: 1,
    borderColor: "rgba(103,232,249,0.34)",
  },
  previewTitle: {
    color: themeColors.text.primary,
    fontSize: 16,
    fontWeight: "800",
  },
  pageContentFit: {
    flex: 1,
    justifyContent: "center",
  },
  pageContentScroll: {
    justifyContent: "flex-start",
  },
  keyboardFit: {
    flex: 1,
    justifyContent: "center",
  },
  keyboardScroll: {
    flex: 1,
  },
  stack: {
    gap: 12,
  },
  input: {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  message: {
    fontSize: 14,
    lineHeight: 18,
  },
  actions: {
    gap: 10,
    marginTop: 2,
  },
});
