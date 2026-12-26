import React, { useEffect, useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import { savePendingConnect } from "@/lib/online-game/onlineGameMemory";
import { OnlineGameError } from "@/lib/online-game/onlineGameResult";
import { buildConnectedTableUrl, readTableCode, requestOnlineKey } from "@/lib/online-game/onlineProfile";
import { supabase } from "@/lib/supabase";
import { useAuthBootstrapStatus, useAuthProfile, useAuthSession } from "@/store/useStore";
import { colors as themeColors } from "@/theme/colors";
import { buildHomeRoute } from "@/utils/appRoutes";
import { recognizePlayerColor } from "@/utils/playerColor";
import { resolvePlayerDisplayName } from "@/utils/playerDisplayName";

/** Opens the online table so that every game finished there joins this account. */
export default function ConnectOnlineScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ back?: string | string[] }>();
  const back = (Array.isArray(params.back) ? params.back[0] : params.back) ?? "";
  const code = readTableCode(back);
  const profileId = useAuthSession()?.user?.id;
  const profile = useAuthProfile();
  const bootstrapStatus = useAuthBootstrapStatus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The app shows the login screen next and would forget where this began.
  useEffect(() => {
    if (bootstrapStatus === "ready" && !profileId) void savePendingConnect(code ? `/t/${code}` : "");
  }, [bootstrapStatus, code, profileId]);

  const name = profile
    ? resolvePlayerDisplayName({ name: profile.player_name, displayName: profile.display_name })
    : "";

  const connect = async () => {
    if (busy || !profile) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Sign in again to connect.");
      const url = buildConnectedTableUrl({
        key: await requestOnlineKey(data.session.access_token),
        name,
        color: recognizePlayerColor(profile.favorite_color),
        code,
      });
      if (Platform.OS === "web") window.location.assign(url);
      else await Linking.openURL(url);
    } catch (connectError) {
      setError(
        connectError instanceof OnlineGameError
          ? connectError.message
          : "The online table could not be opened. Try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageShell preset="quiet" density="compact">
      <HeroCard
        eyebrow="Online"
        title="Play online"
        size="compact"
        headerAction={
          <ActionButton
            title="Back"
            variant="ghost"
            onPress={() => goBackOrReplace(router, buildHomeRoute())}
          />
        }
      />
      <SectionCard title="Connect this device" plainTitle>
        <View style={styles.body}>
          <Text style={styles.text}>
            Every online game you finish on this device is added to your profile by itself. Games with
            AI crew go to their own page and never count in rankings.
          </Text>
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <ActionButton
            title={busy ? "Opening…" : name ? `Continue as ${name}` : "Continue"}
            disabled={busy || !profile}
            onPress={() => void connect()}
          />
        </View>
      </SectionCard>
    </PageShell>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 14,
  },
  text: {
    color: themeColors.text.body,
    fontSize: 15,
    lineHeight: 22,
  },
  error: {
    color: themeColors.accent.error,
    fontSize: 14,
  },
});
