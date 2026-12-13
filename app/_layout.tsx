import "react-native-gesture-handler";

import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Dimensions,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type DimensionValue,
} from "react-native";
import * as Linking from "expo-linking";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import MissingPasscodePrompt from "@/components/auth/MissingPasscodePrompt";
import RootErrorBoundary from "@/components/status/RootErrorBoundary";
import Text from "@/components/ui/Text";
import WebAlertHost from "@/components/web/WebAlertHost";
import WebAppFrame from "@/components/web/WebAppFrame";
import WebUpdateBanner from "@/components/web/WebUpdateBanner";
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";
import { installErrorReporting } from "@/lib/telemetry/errorReporting";
import {
  hasAuthCallbackPayload,
  isAuthCallbackUrl,
} from "@/lib/auth/handleAuthCallback";
import { useSharedCloudBootstrap } from "@/lib/auth/useSharedCloudBootstrap";
import { reconcileStaleRollupOnForeground } from "@/lib/cloud/analytics/reconcileStaleRollup";
import { loadRegisteredProfiles } from "@/lib/cloud/loadRegisteredProfiles";
import { setMyPlayerPasscode } from "@/lib/cloud/playerAccess";
import { formatSupabaseConfigError } from "@/lib/supabase";
import { installWebAlert } from "@/lib/web/webAlert";
import { useStore } from "@/store/useStore";
import { ThemeProvider, useTheme } from "@/theme";
import { APP_ROUTES } from "@/utils/appRoutes";
import { mergeRegisteredProfilesIntoPlayers } from "@/utils/registeredProfilePlayer";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const IS_WEB = Platform.OS === "web";

// Native places the background elements from the window size read once at
// startup. A browser window can be resized or rotated at any time, so on web
// the same offsets are percentages of the full-window shell and follow it.
function heightOffset(fraction: number): DimensionValue {
  return IS_WEB ? `${fraction * 100}%` as `${number}%` : SCREEN_HEIGHT * fraction;
}

// STAR_POSITIONS covers one phone screen; on web the pattern repeats in tiles
// of this size until it fills the window.
const STAR_TILE_WIDTH = 372;
const STAR_TILE_HEIGHT = 1100;

const STAR_POSITIONS = [
  { top: 28, left: 24, size: 2, opacity: 0.55 },
  { top: 52, left: 88, size: 2, opacity: 0.9 },
  { top: 74, left: 164, size: 1.5, opacity: 0.5 },
  { top: 96, left: 304, size: 2, opacity: 0.7 },
  { top: 118, left: 222, size: 1.5, opacity: 0.65 },
  { top: 142, left: 48, size: 2, opacity: 0.8 },
  { top: 170, left: 134, size: 1.5, opacity: 0.45 },
  { top: 194, left: 278, size: 2, opacity: 0.75 },
  { top: 228, left: 18, size: 1.5, opacity: 0.55 },
  { top: 250, left: 112, size: 2, opacity: 0.85 },
  { top: 276, left: 196, size: 1.5, opacity: 0.6 },
  { top: 302, left: 326, size: 2, opacity: 0.8 },
  { top: 332, left: 72, size: 1.5, opacity: 0.5 },
  { top: 360, left: 154, size: 2, opacity: 0.72 },
  { top: 388, left: 246, size: 1.5, opacity: 0.9 },
  { top: 414, left: 344, size: 2, opacity: 0.58 },
  { top: 448, left: 36, size: 1.5, opacity: 0.68 },
  { top: 472, left: 126, size: 2, opacity: 0.82 },
  { top: 498, left: 214, size: 1.5, opacity: 0.52 },
  { top: 524, left: 292, size: 2, opacity: 0.76 },
  { top: 552, left: 82, size: 1.5, opacity: 0.62 },
  { top: 578, left: 176, size: 2, opacity: 0.92 },
  { top: 606, left: 332, size: 1.5, opacity: 0.55 },
  { top: 632, left: 52, size: 2, opacity: 0.72 },
  { top: 662, left: 146, size: 1.5, opacity: 0.47 },
  { top: 688, left: 236, size: 2, opacity: 0.84 },
  { top: 714, left: 314, size: 1.5, opacity: 0.62 },
  { top: 742, left: 98, size: 2, opacity: 0.75 },
  { top: 768, left: 192, size: 1.5, opacity: 0.54 },
  { top: 792, left: 276, size: 2, opacity: 0.88 },
  { top: 826, left: 26, size: 1.5, opacity: 0.42 },
  { top: 854, left: 122, size: 2, opacity: 0.78 },
  { top: 880, left: 208, size: 1.5, opacity: 0.58 },
  { top: 906, left: 336, size: 2, opacity: 0.7 },
  { top: 936, left: 64, size: 1.5, opacity: 0.64 },
  { top: 962, left: 158, size: 2, opacity: 0.87 },
  { top: 988, left: 252, size: 1.5, opacity: 0.49 },
  { top: 1014, left: 308, size: 2, opacity: 0.79 },
  { top: 1046, left: 40, size: 1.5, opacity: 0.53 },
  { top: 1072, left: 182, size: 2, opacity: 0.9 },
];

function renderStars(keyPrefix: string, offsetLeft = 0, offsetTop = 0) {
  return STAR_POSITIONS.map((star, index) => (
    <View
      key={`${keyPrefix}-${index}`}
      style={[
        styles.star,
        {
          top: star.top + offsetTop,
          left: star.left + offsetLeft,
          width: star.size,
          height: star.size,
          borderRadius: star.size / 2,
          opacity: star.opacity,
        },
      ]}
    />
  ));
}

function StarField() {
  return (
    <View style={styles.starField} pointerEvents="none">
      {renderStars("star")}
    </View>
  );
}

function WebStarField() {
  const { width, height } = useWindowDimensions();
  const columns = Math.max(1, Math.ceil(width / STAR_TILE_WIDTH));
  const rows = Math.max(1, Math.ceil(height / STAR_TILE_HEIGHT));

  const stars = useMemo(() => {
    const tiles: React.ReactNode[] = [];
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        tiles.push(
          renderStars(
            `star-${row}-${column}`,
            column * STAR_TILE_WIDTH,
            row * STAR_TILE_HEIGHT,
          ),
        );
      }
    }
    return tiles;
  }, [columns, rows]);

  return (
    <View style={styles.starField} pointerEvents="none">
      {stars}
    </View>
  );
}

function AppBackground() {
  return (
    <>
      <View nativeID={IS_WEB ? "web-nebula" : undefined} style={styles.baseBg} pointerEvents="none" />
      {IS_WEB ? <WebStarField /> : <StarField />}
      {!IS_WEB ? (
        <>
          <View style={styles.nebulaAlloy} pointerEvents="none" />
          <View style={styles.nebulaAccent} pointerEvents="none" />
          <View style={styles.topGlow} pointerEvents="none" />
          <View style={styles.sideGlow} pointerEvents="none" />
          <View style={styles.bottomGlow} pointerEvents="none" />
        </>
      ) : null}
      <View style={styles.orbitRing} pointerEvents="none" />
      <View style={styles.orbitRingSecondary} pointerEvents="none" />
      <View style={styles.gridFade} pointerEvents="none" />
    </>
  );
}

function LoadingOverlay({
  message,
  showAction,
  onAction,
}: {
  message: string;
  showAction: boolean;
  onAction: () => void | Promise<void>;
}) {
  return (
    <View style={styles.overlayBackdrop}>
      <View style={styles.overlayCard}>
        <ActivityIndicator color={MOONRAKERS_PALETTE.accent} size="large" />
        <Text style={styles.overlayTitle}>Loading account</Text>
        <Text style={styles.overlayMessage}>{message}</Text>
        {showAction ? (
          <Pressable onPress={onAction} style={styles.overlayButton}>
            <Text style={styles.overlayButtonText}>Go to login</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function AppNavigator() {
  const theme = useTheme();
  const router = useRouter();
  const { authError, authBootstrapStatus, handleOverlayEscape, showBlockingOverlay } =
    useSharedCloudBootstrap();
  const setPlayers = useStore((state) => state.setPlayers);
  const authSession = useStore((state) => state.authSession);
  const authProfile = useStore((state) => state.authProfile);
  const clearAuthState = useStore((state) => state.clearAuthState);
  const setGroups = useStore((state) => state.setGroups);
  const setGames = useStore((state) => state.setGames);
  const hydrateAuthBootstrap = useStore((state) => state.hydrateAuthBootstrap);
  const players = useStore((state) => state.players);
  const upsertRegisteredProfile = useStore(
    (state) => state.upsertRegisteredProfile,
  );
  const [dismissedPasscodePromptFor, setDismissedPasscodePromptFor] = useState<
    string | null
  >(null);
  const [savingRequiredPasscode, setSavingRequiredPasscode] = useState(false);
  const [requiredPasscodeError, setRequiredPasscodeError] = useState<
    string | null
  >(null);

  const signedInProfilePlayer = useMemo(() => {
    const profileId = String(authSession?.user?.id ?? "").trim();
    return players.find((player) => player.id === profileId) ?? null;
  }, [authSession?.user?.id, players]);

  const shouldPromptForPasscode = Boolean(
    authBootstrapStatus === "ready" &&
      !showBlockingOverlay &&
      authSession?.user?.id &&
      authProfile?.player_name &&
      signedInProfilePlayer?.isGuest !== true &&
      signedInProfilePlayer?.hasPasscode === false &&
      dismissedPasscodePromptFor !== authSession.user.id,
  );

  useEffect(() => {
    setDismissedPasscodePromptFor(null);
    setRequiredPasscodeError(null);
  }, [authSession?.user?.id]);

  async function handleRequiredPasscodeSave(passcode: string) {
    if (!signedInProfilePlayer || !authSession?.user?.id) return;

    setSavingRequiredPasscode(true);
    setRequiredPasscodeError(null);
    try {
      await setMyPlayerPasscode(passcode);
      upsertRegisteredProfile({
        id: signedInProfilePlayer.id,
        name: signedInProfilePlayer.name,
        displayName: signedInProfilePlayer.displayName,
        color: signedInProfilePlayer.color,
        assignedCardArtIndex: signedInProfilePlayer.assignedCardArtIndex,
        hasSavedGames: signedInProfilePlayer.hasSavedGames,
        isGuest: false,
        hasPasscode: true,
      });
    } catch (error) {
      setRequiredPasscodeError(formatSupabaseConfigError(error));
    } finally {
      setSavingRequiredPasscode(false);
    }
  }

  useEffect(() => {
    if (authBootstrapStatus !== "ready") return;
    const session = authSession;
    const profile = authProfile;
    if (!session?.user?.id) {
      clearAuthState();
      setPlayers([]);
      setGroups([]);
      setGames([]);
      return;
    }
    if (!profile?.player_name) {
      setPlayers([]);
      setGroups([]);
      setGames([]);
      hydrateAuthBootstrap({ session, profile });
      return;
    }
  }, [authBootstrapStatus, authSession, authProfile, clearAuthState, hydrateAuthBootstrap, setPlayers, setGroups, setGames]);

  // A stale rollup can outlive the once-per-session reconcile when the app stays in
  // memory for days; returning to the foreground re-checks on a throttle.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && useStore.getState().authSession?.user?.id) {
        void reconcileStaleRollupOnForeground();
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (authBootstrapStatus !== "ready") return undefined;
    let active = true;
    loadRegisteredProfiles().then((profiles) => {
      if (!active) return;
      const current = useStore.getState().players;
      setPlayers(mergeRegisteredProfilesIntoPlayers(current, profiles));
    }).catch((err) => { console.error("[layout] loadRegisteredProfiles failed:", err); });
    return () => { active = false; };
  }, [authBootstrapStatus, setPlayers]);

  useEffect(() => {
    let active = true;

    async function routeAuthUrl(url: string | null) {
      if (!active || !url) {
        return;
      }

      if (!isAuthCallbackUrl(url) || !hasAuthCallbackPayload(url)) {
        return;
      }

      router.replace({
        pathname: APP_ROUTES.authCallback,
        params: { confirmation_url: url },
      });
    }

    void Linking.getInitialURL().then(routeAuthUrl);

    const subscription = Linking.addEventListener("url", (event) => {
      void routeAuthUrl(event.url);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [router]);

  return (
    <View
      style={[
        styles.appShell,
        { backgroundColor: theme.colors.background.primary },
      ]}
    >
      <AppBackground />

      <StatusBar style="light" />

      <WebAppFrame>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: "fade",
            contentStyle: {
              backgroundColor: "transparent",
            },
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Screen name="register" />
          <Stack.Screen name="auth/callback" />
          <Stack.Screen name="reset-password" />
        </Stack>
      </WebAppFrame>

      {showBlockingOverlay ? (
        <LoadingOverlay
          message={
            authError
              ? authError
              : "Restoring your Moonrakers session and profile."
          }
          showAction
          onAction={handleOverlayEscape}
        />
      ) : null}

      <MissingPasscodePrompt
        visible={shouldPromptForPasscode}
        username={
          signedInProfilePlayer?.name ??
          String(authProfile?.player_name ?? "Signed-in player")
        }
        busy={savingRequiredPasscode}
        error={requiredPasscodeError}
        onSave={(passcode) => {
          void handleRequiredPasscodeSave(passcode);
        }}
        onDismiss={() => {
          setRequiredPasscodeError(null);
          setDismissedPasscodePromptFor(authSession?.user?.id ?? null);
        }}
      />

      {Platform.OS === "web" ? <WebAlertHost /> : null}
    </View>
  );
}

// Crash telemetry hooks the global handler once, before the first render.
installErrorReporting();

// React Native Web's Alert.alert does nothing, so every confirm in the app
// would silently skip its callbacks; route it to WebAlertHost instead.
if (Platform.OS === "web") {
  installWebAlert(Alert);
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider>
          <RootErrorBoundary>
            <AppNavigator />
          </RootErrorBoundary>
          {/* Outside the error boundary, so a crashed tab can still load a fix. */}
          {Platform.OS === "web" ? <WebUpdateBanner /> : null}
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: MOONRAKERS_PALETTE.deep,
  },
  appShell: {
    flex: 1,
    position: "relative",
    overflow: "hidden",
  },
  baseBg: {
    ...StyleSheet.absoluteFill,
    // On a wide browser window this shows in the gutters beside the app
    // column, so web matches the first paint in public/index.html.
    backgroundColor: IS_WEB ? MOONRAKERS_PALETTE.deep : "#02030A",
  },
  starField: {
    ...StyleSheet.absoluteFill,
    opacity: 0.32,
  },
  star: {
    position: "absolute",
    backgroundColor: "#FFFFFF",
  },
  nebulaAlloy: {
    position: "absolute",
    top: heightOffset(0.12),
    left: 0.08 * SCREEN_WIDTH,
    width: 280,
    height: 280,
    borderRadius: 180,
    backgroundColor: `${MOONRAKERS_PALETTE.alloy}14`,
    transform: [{ scaleX: 1.08 }, { rotate: "8deg" }],
  },
  nebulaAccent: {
    position: "absolute",
    top: heightOffset(0.48),
    right: -40,
    width: 240,
    height: 240,
    borderRadius: 160,
    backgroundColor: `${MOONRAKERS_PALETTE.accent}1A`,
    transform: [{ scaleX: 1.18 }, { rotate: "-12deg" }],
  },
  topGlow: {
    position: "absolute",
    top: -140,
    left: -60,
    right: -60,
    height: 320,
    borderRadius: 999,
    backgroundColor: `${MOONRAKERS_PALETTE.accent}2E`,
    transform: [{ scaleX: 1.3 }, { rotate: "2deg" }],
  },
  sideGlow: {
    position: "absolute",
    right: -120,
    top: "25%",
    width: 260,
    height: 260,
    borderRadius: 999,
    backgroundColor: `${MOONRAKERS_PALETTE.accent}20`,
  },
  bottomGlow: {
    position: "absolute",
    bottom: -140,
    left: -40,
    right: -40,
    height: 280,
    borderRadius: 999,
    backgroundColor: `${MOONRAKERS_PALETTE.alloy}14`,
  },
  orbitRing: {
    position: "absolute",
    width: 500,
    height: 500,
    borderRadius: 250,
    borderWidth: 1,
    borderColor: `${MOONRAKERS_PALETTE.accent}29`,
    top: heightOffset(0.2),
    left: -150,
    transform: [{ rotate: "25deg" }],
  },
  orbitRingSecondary: {
    position: "absolute",
    width: 340,
    height: 340,
    borderRadius: 170,
    borderWidth: 1,
    borderColor: `${MOONRAKERS_PALETTE.alloy}24`,
    bottom: heightOffset(0.08),
    right: -90,
    transform: [{ rotate: "-18deg" }],
  },
  gridFade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(255,255,255,0.015)",
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    backgroundColor: `${MOONRAKERS_PALETTE.deep}B8`,
  },
  overlayCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: `${MOONRAKERS_PALETTE.accent}47`,
    backgroundColor: MOONRAKERS_PALETTE.surface,
    paddingHorizontal: 22,
    paddingVertical: 24,
    alignItems: "center",
    gap: 12,
  },
  overlayTitle: {
    color: MOONRAKERS_PALETTE.text,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  overlayMessage: {
    color: MOONRAKERS_PALETTE.secondaryText,
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  overlayButton: {
    marginTop: 6,
    minHeight: 52,
    width: "100%",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: MOONRAKERS_PALETTE.accent,
    borderWidth: 1,
    borderColor: MOONRAKERS_PALETTE.accent,
  },
  overlayButtonText: {
    color: MOONRAKERS_PALETTE.onAccent,
    fontSize: 16,
    fontWeight: "900",
  },
});
