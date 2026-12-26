import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {
  buildOnlineGameStats,
  type ArmoryLine,
  type AssistLine,
  type OnlineDataGame,
  type PlaceLine,
} from "@/lib/online-data/onlineGameStats";
import { colors as themeColors } from "@/theme/colors";

const TABS = [
  { key: "missions", label: "Missions" },
  { key: "assists", label: "Assists" },
  { key: "parts", label: "Ship parts" },
  { key: "crew", label: "Crew" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const FIRST_ROWS = 12;

const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount} ${amount === 1 ? one : many}`;
const times = (amount: number) =>
  amount === 1 ? "once" : amount === 2 ? "twice" : `${amount} times`;

type Line = { key: string; title: string; value: string; detail: string };

const describePlace = (line: PlaceLine, place?: string | null) =>
  [
    ...(place ? [place] : []),
    ...(line.flown ? [`${line.won} of ${line.flown} succeeded`] : []),
    `offered ${times(line.offered)}`,
  ].join(", ");

function describeAssists(line: AssistLine) {
  return [
    `Led ${count(line.led, "mission")}`,
    ...(line.helped ? [`${line.helpedWon} of ${line.helped} assists succeeded`] : []),
    ...(line.prestige || line.credits
      ? [`earned ${line.prestige} prestige and ${count(line.credits, "credit")} helping`]
      : []),
    ...(line.refused ? [`said no ${times(line.refused)}`] : []),
  ].join(", ");
}

function describeCard(line: ArmoryLine) {
  return [
    line.seen ? `In the Armory ${times(line.seen)}` : "Never in the Armory",
    ...(line.boughtByMe ? [`you bought it ${times(line.boughtByMe)}`] : []),
    ...(line.price !== null ? [`${line.price} credits on average`] : []),
    ...(line.gained ? [`taken free ${times(line.gained)}`] : []),
    ...(line.owners ? [`${line.ownersWon} of ${count(line.owners, "owner")} won`] : []),
  ].join(", ");
}

const toCardLines = (lines: readonly ArmoryLine[]): Line[] =>
  lines.map((line, index) => ({
    key: `${line.name}-${index}`,
    title: line.name,
    value: line.bought ? `${line.bought} bought` : "Not bought",
    detail: describeCard(line),
  }));

function Lines({ title, lines, empty }: { title: string; lines: Line[]; empty: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, FIRST_ROWS);
  return (
    <SectionCard title={title} plainTitle>
      {lines.length ? null : <Text style={styles.detail}>{empty}</Text>}
      {shown.map((line) => (
        <View key={line.key} style={styles.row} accessible>
          <View style={styles.top}>
            <Text style={styles.name}>{line.title}</Text>
            <Text style={styles.value}>{line.value}</Text>
          </View>
          {line.detail ? (
            <Text style={styles.detail}>{line.detail.charAt(0).toUpperCase() + line.detail.slice(1)}</Text>
          ) : null}
        </View>
      ))}
      {lines.length > FIRST_ROWS ? (
        <ActionButton
          title={all ? "Show fewer" : `Show all ${lines.length}`}
          variant="ghost"
          onPress={() => setAll(!all)}
        />
      ) : null}
    </SectionCard>
  );
}

/** Missions, assists, ship parts and crew, from one online game or from many. */
export default function OnlineDataSections({ games }: { games: readonly OnlineDataGame[] }) {
  const [tab, setTab] = useState<TabKey>("missions");
  const stats = useMemo(() => buildOnlineGameStats(games), [games]);
  const partial = games.filter((game) => !game.log.complete).length;

  return (
    <>
      <SegmentedControl items={TABS} value={tab} onChange={setTab} />

      {tab === "missions" ? (
        <>
          <Lines
            title="Where missions were flown"
            empty="No missions were flown."
            lines={stats.places.map((line) => ({
              key: line.name,
              title: line.name,
              value: line.flown ? `${line.flown} flown` : "Not flown",
              detail: describePlace(line),
            }))}
          />
          <Lines
            title="Missions"
            empty="No missions yet."
            lines={stats.missions.map((line, index) => ({
              key: `${line.name}-${index}`,
              title: line.name,
              value: line.flown ? `${line.flown} flown` : "Not flown",
              detail: describePlace(line, line.place),
            }))}
          />
          {stats.calledOff ? (
            <Text style={styles.detail}>{count(stats.calledOff, "mission was", "missions were")} called off.</Text>
          ) : null}
        </>
      ) : null}

      {tab === "assists" ? (
        <Lines
          title="Assists"
          empty="No assists yet."
          lines={stats.assists.map((line) => ({
            key: line.key,
            title: line.name,
            value: count(line.helped, "assist"),
            detail: describeAssists(line),
          }))}
        />
      ) : null}

      {tab === "parts" ? (
        <>
          <Lines title="Ship parts" empty="No ship parts yet." lines={toCardLines(stats.parts)} />
          {stats.upgrades.length ? (
            <Lines
              title="+ and × cards"
              empty=""
              lines={stats.upgrades.map((line) => ({
                key: line.name,
                title: line.name,
                value: `${line.bought} bought`,
                detail: line.boughtByMe ? `You bought it ${times(line.boughtByMe)}` : "",
              }))}
            />
          ) : null}
        </>
      ) : null}

      {tab === "crew" ? (
        <Lines title="Crew" empty="No crew yet." lines={toCardLines(stats.crew)} />
      ) : null}

      {partial ? (
        <Text style={styles.detail}>
          {games.length === 1
            ? "This game's log is missing some turns."
            : `${count(partial, "game is", "games are")} missing some turns.`}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 2,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: themeColors.border.subtle,
  },
  top: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
  },
  name: {
    flex: 1,
    minWidth: 0,
    color: themeColors.text.primary,
    fontSize: 16,
    fontWeight: "700",
  },
  value: {
    color: themeColors.text.body,
    fontSize: 14,
    fontVariant: ["tabular-nums"],
  },
  detail: {
    color: themeColors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
  },
});
