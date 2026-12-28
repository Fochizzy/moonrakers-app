import React, { useState } from "react";
import { Linking, Platform, StyleSheet } from "react-native";

import MoonrakersLaunchButton from "@/components/online-game/MoonrakersLaunchButton";
import ActionButton from "@/components/ui/ActionButton";
import Text from "@/components/ui/Text";
import { OnlineGameError } from "@/lib/online-game/onlineGameResult";
import { buildConnectedTableUrl, requestOnlineKey } from "@/lib/online-game/onlineProfile";
import { supabase } from "@/lib/supabase";
import { useAuthProfile } from "@/store/useStore";
import { colors } from "@/theme/colors";
import { recognizePlayerColor } from "@/utils/playerColor";
import { resolvePlayerDisplayName } from "@/utils/playerDisplayName";

export default function PlayOnlineButton({ code, launch = false }: { code?: string | null; launch?: boolean }) {
  const profile = useAuthProfile();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    <>
      {launch ? (
        <MoonrakersLaunchButton busy={busy} disabled={busy || !profile} name={name} onPress={connect} />
      ) : (
        <ActionButton
          title={busy ? "Opening…" : "Play online"}
          subtitle={name ? `Continue as ${name}` : undefined}
          disabled={busy || !profile}
          onPress={connect}
        />
      )}
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.accent.error, fontSize: 14 },
});
