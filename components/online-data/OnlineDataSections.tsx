import React, { useMemo, useState } from "react";
import { StyleSheet } from "react-native";

import OnlineFriends from "@/components/online-data/OnlineFriends";
import Lines, { count, times, type Line } from "@/components/online-data/OnlineLines";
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
  { key: "parts", label: "Parts" },
  { key: "crew", label: "Crew" },
] as const;
const FRIEND_TABS = [{ key: "friends", label: "Friends" }, ...TABS] as const;
type TabKey = (typeof FRIEND_TABS)[number]["key"];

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

type OnlineDataSectionsProps = {
  games: readonly OnlineDataGame[];
  /** Adds the tab about the people you play with. Not for AI crew games. */
  friends?: boolean;
};

/** Missions, assists, ship parts and crew, from one online game or from many. */
export default function OnlineDataSections({ games, friends = false }: OnlineDataSectionsProps) {
  const [tab, setTab] = useState<TabKey>(friends ? "friends" : "missions");
  const stats = useMemo(() => buildOnlineGameStats(games), [games]);
  const partial = games.filter((game) => !game.log.complete).length;

  return (
    <>
      <SegmentedControl items={friends ? FRIEND_TABS : TABS} value={tab} onChange={setTab} />

      {tab === "friends" ? <OnlineFriends games={games} /> : null}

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
  detail: {
    color: themeColors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
  },
});
