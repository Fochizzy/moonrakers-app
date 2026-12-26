import React, { useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import ActionButton from "@/components/ui/ActionButton";
import AppHeader from "@/components/ui/AppHeader";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import {
  useAuthProfile,
  useAuthSession,
  useGames,
  useGroups,
  useHydrateCloudSnapshot,
  usePlayers,
  useStore,
} from "@/store/useStore";
import { loadHydratedCloudState } from "@/lib/cloud/loadHydratedCloudState";
import { importBackupFromPicker } from "@/lib/migration/importBackupFromPicker";
import { buildPlayersCsv, exportGamesToCSV } from "@/utils/csv/exportCSV";
import { shareTextFile } from "@/utils/files/textFiles";
import { supabase } from "@/lib/supabase";
import { commitFeedback, warningFeedback } from "@/utils/haptics";
import { buildHomeRoute, buildOnlineGameRoute } from "@/utils/appRoutes";
import { coerceUuid } from "@/lib/ids/uuid";

import { palette as themePalette } from '@/theme/colors';
type BusyAction = "backup" | "players" | "import" | null;

type ErrorDigest = {
  isOwner?: boolean;
  total30d?: number;
  fatal30d?: number;
  last7d?: number;
  latest?: Array<{
    message?: string;
    platform?: string;
    appVersion?: string | null;
    isFatal?: boolean;
    count?: number;
    lastSeen?: string;
  }>;
};

function toCount(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function timestampSlug(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-");
}

// In a browser an export is a plain download with no share sheet, so say
// where the file went: phones put it in the Downloads folder.
function describeDownload(fileName: string, contents: string) {
  return `Downloaded ${fileName} (${contents}). Find it in your Downloads folder.`;
}

export default function DataBackupScreen() {
  const router = useRouter();
  const players = usePlayers() ?? [];
  const groups = useGroups() ?? [];
  const games = useGames() ?? [];
  const authSession = useAuthSession();
  const authProfile = useAuthProfile();
  const hydrateCloudSnapshot = useHydrateCloudSnapshot();

  const [busy, setBusy] = useState<BusyAction>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [errorDigest, setErrorDigest] = useState<ErrorDigest | null>(null);

  const signedInProfileId = String(authSession?.user?.id ?? "").trim();
  const signedInPlayerName = String(
    (authProfile as Record<string, unknown> | null)?.player_name ?? "",
  ).trim();
  const canImport = Boolean(signedInProfileId && signedInPlayerName);

  const summary = useMemo(
    () => ({
      players: players.length,
      groups: groups.length,
      games: games.length,
    }),
    [players.length, groups.length, games.length],
  );

  // Legacy import matches saved player names to cloud profiles, keyed by the
  // lowercased name the payload builder uses.
  const resolvedProfilesByName = useMemo(() => {
    const resolved: Record<string, { id: string; player_name: string }> = {};

    for (const player of players as Array<Record<string, unknown>>) {
      const id = coerceUuid(player?.id);
      const name = String(player?.name ?? "").trim();
      if (!id || !name) continue;
      resolved[name.toLowerCase()] = { id, player_name: name };
    }

    return resolved;
  }, [players]);

  async function handleExportBackup() {
    if (busy) return;

    if (!games.length && !players.length) {
      warningFeedback();
      Alert.alert("Nothing to export", "Play or import a game first.");
      return;
    }

    setBusy("backup");
    try {
      const fileName = `Moonrakers-backup-${timestampSlug(new Date())}.json`;
      const exported = await exportGamesToCSV(
        {
          players: players as never,
          groups,
          games,
          meta: {
            exportedBy: signedInPlayerName || null,
            profileId: signedInProfileId || null,
          },
        },
        fileName,
      );
      commitFeedback();
      setLastResult(
        exported.delivery === "download"
          ? describeDownload(
              exported.fileName,
              `${summary.games} games, ${summary.players} players and ${summary.groups} groups`,
            )
          : `Exported ${summary.games} games, ${summary.players} players and ${summary.groups} groups.`,
      );
    } catch (error) {
      console.error("Export backup failed:", error);
      warningFeedback();
      Alert.alert(
        "Export failed",
        error instanceof Error ? error.message : "Could not write the backup file.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleExportPlayersCsv() {
    if (busy) return;

    if (!players.length) {
      warningFeedback();
      Alert.alert("No players", "Add players before exporting a roster CSV.");
      return;
    }

    setBusy("players");
    try {
      const exported = await shareTextFile({
        fileName: `Moonrakers-players-${timestampSlug(new Date())}.csv`,
        contents: buildPlayersCsv(players as never),
        mimeType: "text/csv",
        uti: "public.comma-separated-values-text",
        dialogTitle: "Choose where to send your roster CSV",
      });

      commitFeedback();
      setLastResult(
        exported.delivery === "download"
          ? describeDownload(exported.fileName, `${summary.players} players`)
          : `Exported ${summary.players} players as CSV.`,
      );
    } catch (error) {
      console.error("Export players CSV failed:", error);
      warningFeedback();
      Alert.alert(
        "Export failed",
        error instanceof Error ? error.message : "Could not write the roster CSV.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleImportBackup() {
    if (busy) return;

    if (!canImport) {
      warningFeedback();
      Alert.alert(
        "Sign in first",
        "Importing writes games into your cloud league, so you need to be signed in.",
      );
      return;
    }

    setBusy("import");
    try {
      const result = await importBackupFromPicker({
        signedInProfileId,
        signedInPlayerName,
        resolvedProfilesByName,
      });

      if (!result.imported) {
        setBusy(null);
        return;
      }

      const stillSignedIn = () => useStore.getState().authSession?.user?.id === signedInProfileId;
      if (!stillSignedIn()) return;
      commitFeedback();
      const historicalPlayers = result.historicalPlayerEntries > 0
        ? " Players without a verified account link were restored as saved names."
        : "";
      setLastResult(
        `Imported ${result.importedGames} games and ${result.importedGroups} groups.${historicalPlayers}`,
      );
      try {
        const hydrated = await loadHydratedCloudState(authSession);
        if (stillSignedIn()) hydrateCloudSnapshot(hydrated);
      } catch (error) {
        console.warn("Backup imported, but the league view could not refresh.", error);
      }
    } catch (error) {
      console.error("Import backup failed:", error);
      warningFeedback();
      Alert.alert(
        "Import failed",
        error instanceof Error ? error.message : "Could not read that backup file.",
      );
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    let active = true;

    async function loadDigest() {
      try {
        const { data } = await supabase.rpc("get_error_report_digest");
        if (!active || !data || typeof data !== "object") {
          return;
        }
        const digest = data as ErrorDigest;
        if (digest.isOwner) {
          setErrorDigest(digest);
        }
      } catch {
        // The digest is a convenience; failing to load it is not an error.
      }
    }

    if (signedInProfileId) {
      void loadDigest();
    }

    return () => {
      active = false;
    };
  }, [signedInProfileId]);

  return (
    <PageShell preset="quiet">
      <AppHeader
        eyebrow="Data"
        title="Backup & Export"
        subtitle="Take your league history with you"
      />

      <SectionCard
        title="What you have"
        subtitle={`${summary.games} games · ${summary.players} players · ${summary.groups} groups`}
      >
        <Text style={styles.body}>
          A backup is a single JSON file holding every game, round, player and group on this
          account. It restores into this app and is readable anywhere else.
        </Text>
      </SectionCard>

      <SectionCard title="Export">
        <View style={styles.actions}>
          <ActionButton
            title="Export full backup"
            subtitle="JSON · every game, round and player"
            variant="primary"
            disabled={busy !== null}
            onPress={() => {
              void handleExportBackup();
            }}
          />
          <ActionButton
            title="Export roster CSV"
            subtitle="Spreadsheet-friendly player metrics"
            variant="secondary"
            disabled={busy !== null}
            onPress={() => {
              void handleExportPlayersCsv();
            }}
          />
        </View>
      </SectionCard>

      <SectionCard
        title="Import"
        subtitle={canImport ? undefined : "Sign in to import"}
      >
        <Text style={styles.body}>
          Restores a Moonrakers backup file into your cloud league. Games already on this
          account are skipped. Players keep their scores and turns. Other accounts are
          linked only when the game matches a verified group you belong to.
        </Text>
        <View style={styles.actions}>
          <ActionButton
            title="Import backup file"
            subtitle="Pick a Moonrakers .json backup"
            variant="ghost"
            disabled={busy !== null || !canImport}
            onPress={() => {
              void handleImportBackup();
            }}
          />
          <ActionButton
            title="Paste game link"
            subtitle="Log a finished online game"
            variant="ghost"
            disabled={busy !== null || !canImport}
            onPress={() => router.push(buildOnlineGameRoute())}
          />
        </View>
      </SectionCard>

      {errorDigest ? (
        <SectionCard
          title="Crash reports"
          subtitle={`${toCount(errorDigest.last7d)} this week · ${toCount(errorDigest.total30d)} in 30 days (${toCount(errorDigest.fatal30d)} fatal)`}
        >
          {Array.isArray(errorDigest.latest) && errorDigest.latest.length > 0 ? (
            <View style={styles.digestList}>
              {errorDigest.latest.map((entry, index) => (
                <View key={`${entry.message}-${index}`} style={styles.digestRow}>
                  <Text style={styles.digestMessage} numberOfLines={2}>
                    {entry.isFatal ? "⚠ " : ""}
                    {entry.message}
                  </Text>
                  <Text style={styles.digestMeta}>
                    {entry.platform} · v{entry.appVersion ?? "?"} · x{toCount(entry.count)}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.digestEmpty}>
              No crashes reported in the last 30 days.
            </Text>
          )}
        </SectionCard>
      ) : null}

      {lastResult ? (
        <SectionCard>
          <Text style={styles.result}>{lastResult}</Text>
        </SectionCard>
      ) : null}

      <View style={styles.footer}>
        <ActionButton
          title="Back"
          variant="ghost"
          onPress={() => router.replace(buildHomeRoute("hubs"))}
        />
      </View>
    </PageShell>
  );
}

const styles = StyleSheet.create({
  body: {
    color: "rgba(226,238,255,0.78)",
    fontSize: 14,
    lineHeight: 19,
  },
  actions: {
    gap: 10,
    marginTop: 12,
  },
  result: {
    color: themePalette.sky[300],
    fontSize: 14,
    fontWeight: "600",
  },
  footer: {
    marginTop: 8,
  },
  digestList: {
    gap: 10,
  },
  digestRow: {
    gap: 2,
  },
  digestMessage: {
    color: themePalette.red[300],
    fontSize: 12,
    fontWeight: "700",
  },
  digestMeta: {
    color: "rgba(226,232,240,0.6)",
    fontSize: 12,
  },
  digestEmpty: {
    color: themePalette.green[300],
    fontSize: 12,
    fontWeight: "600",
  },
});
