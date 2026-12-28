import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  cardDecision, cardEffectiveness, coverCards, flightCardArtForId, getMyGameFlightSummary,
  getTableFlightStatistics, ratingEvidence, type FlightReport,
} from "@moonrakers/analytics-contract";

import OnlineFriends from "@/components/online-data/OnlineFriends";
import Lines, { count, times } from "@/components/online-data/OnlineLines";
import { CardPicture } from "@/components/ui/CardArtwork";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { getDefaultAnalyticsRpcClient } from "@/lib/cloud/analytics/types";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { buildOnlineGameStats, type AssistLine, type OnlineDataGame, type PlaceLine } from "@/lib/online-data/onlineGameStats";
import { colors } from "@/theme/colors";
import { ArmoryReview, ReviewDialog, ReviewList, armoryCard, type ReviewCard } from "./CardReview";

type Tab = "parts" | "crew" | "missions" | "assists" | "friends";
const otherTabs = [{ key: "missions", label: "Missions" }, { key: "assists", label: "Assists" }, { key: "friends", label: "Friends" }] as const;

function describePlace(line: PlaceLine, place?: string | null) {
  return [place, line.flown ? line.won + " of " + line.flown + " succeeded" : null,
    "Offered " + times(line.offered)].filter(Boolean).join(" · ");
}

function describeAssists(line: AssistLine) {
  return [
    `Led ${count(line.led, "mission")}`,
    ...(line.helped ? [`${line.helpedWon} of ${line.helped} assists succeeded`] : []),
    ...(line.prestige || line.credits ? [`earned ${line.prestige} prestige and ${count(line.credits, "credit")} helping`] : []),
    ...(line.refused ? [`said no ${times(line.refused)}`] : []),
  ].join(", ");
}

function CoverTab({ label, cards, backup, selected, onPress }: {
  label: string; cards: ReviewCard[]; backup: (typeof coverCards)[number]; selected: boolean; onPress: () => void;
}) {
  const recorded = cards.find(card => !!card.art);
  const cover = recorded ?? backup;
  return <Pressable accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }}
    aria-selected={selected} onPress={onPress} style={({ pressed }) => [s.cover, selected && s.selected, pressed && s.pressed]}>
    <CardPicture uri={cover.art} label={cover.name} style={s.coverArt} />
    <Text variant="button" style={s.tabTitle}>{label}</Text>
    <Text style={s.caption} numberOfLines={1}>{cover.name}{recorded ? "" : " · Guide"}</Text>
  </Pressable>;
}

function FlightEvidence({ report, id, single, loading, failed }: {
  report: FlightReport | null; id: string; single: boolean; loading: boolean; failed: boolean;
}) {
  const market = report?.rows.find(row => row.card === id && (row.section === "partMarket" || row.section === "crewMarket"));
  const rating = report?.rows.find(row => row.card === id && (row.section === "parts" || row.section === "crew"));
  const decisions = cardDecision(market);
  return <View style={s.evidence}>
    <Text variant="sectionTitle">Trade decisions and flight results</Text>
    {loading || failed ? <Text style={s.detail}>{failed ? "Flight records are unavailable." : "Loading flight records…"}</Text> : <>
      <Text style={s.detail}>{single ? "Your seat in this game" : "All seats at your tables · Up to your latest 100 saved human games"}</Text>
      <Text style={s.metric}>{decisions
        ? count(decisions.bought, "purchase") + " · " + decisions.traded + " traded out"
        : "No buy or trade decision recorded for this card."}</Text>
      {rating && <><Text style={s.metric}>Flight effectiveness · {cardEffectiveness(rating)}</Text>
        <Text style={s.detail}>{ratingEvidence(rating)}</Text></>}
    </>}
  </View>;
}

type Props = { games: readonly OnlineDataGame[]; friends?: boolean; profileId?: string; gameId?: string; historyLoaded?: boolean };

export default function OnlineDataSections({ games, friends = false, profileId, gameId, historyLoaded = true }: Props) {
  const [tab, setTab] = useState<Tab>(friends ? "parts" : "missions");
  const [review, setReview] = useState<ReviewCard | null>(null);
  const [requested, setRequested] = useState(false);
  const stats = useMemo(() => buildOnlineGameStats(games), [games]);
  const parts = useMemo(() => stats.parts.map(armoryCard), [stats.parts]);
  const crew = useMemo(() => stats.crew.map(armoryCard), [stats.crew]);
  const partial = games.filter(game => !game.log.complete).length;
  const key = ["card-review", profileId, gameId || "all"].join("/");
  const evidence = useLiveAnalyticsQuery<FlightReport | null>({
    enabled: Boolean(profileId && requested), queryKey: key,
    load: async () => {
      const client = await getDefaultAnalyticsRpcClient();
      return gameId ? getMyGameFlightSummary(client, gameId) : getTableFlightStatistics(client, null);
    },
  });
  function open(card: ReviewCard) {
    setReview(card);
    if (profileId && card.record) setRequested(true);
  }

  return <>
    <View style={s.tabs} accessibilityRole="tablist" accessibilityLabel="Online game data sections">
      <View style={s.tabRow}>
        <CoverTab label="Ship parts" cards={parts} backup={coverCards[1]!} selected={tab === "parts"} onPress={() => setTab("parts")} />
        <CoverTab label="Crew" cards={crew} backup={coverCards[0]!} selected={tab === "crew"} onPress={() => setTab("crew")} />
      </View>
      <View style={s.tabRow}>{otherTabs.filter(item => friends || item.key !== "friends").map(item =>
        <Pressable key={item.key} accessibilityRole="tab" accessibilityLabel={item.label}
          accessibilityState={{ selected: tab === item.key }} aria-selected={tab === item.key}
          style={({ pressed }) => [s.tab, tab === item.key && s.selected, pressed && s.pressed]} onPress={() => setTab(item.key)}>
          <Text variant="button">{item.label}</Text>
        </Pressable>)}</View>
    </View>

    {!!partial && <Text style={s.detail}>{games.length === 1 ? "This log is missing some turns."
      : count(partial, "game log is", "game logs are") + " missing some turns."} Counts cover the recorded turns.</Text>}

    {tab === "parts" && <>
      <ArmoryReview kind="Ship part" cards={parts} open={open} historyLoaded={historyLoaded} />
      {!!stats.upgrades.length && <SectionCard title="Upgraded action cards" plainTitle>
        <ReviewList cards={stats.upgrades.map(line => ({
          id: line.id, name: line.name, art: flightCardArtForId(line.id), summary: line.bought + " bought",
          detail: line.boughtByMe ? "You bought it " + times(line.boughtByMe) : undefined,
        }))} open={open} empty="" />
      </SectionCard>}
    </>}
    {tab === "crew" && <ArmoryReview kind="Crew" cards={crew} open={open} historyLoaded={historyLoaded} />}
    {tab === "missions" && <>
      <SectionCard title="Mission cards" plainTitle>
        <ReviewList cards={stats.missions.map(line => ({
          id: line.id, name: line.name, art: flightCardArtForId(line.id),
          summary: line.flown ? line.flown + " flown" : "Not flown", detail: describePlace(line, line.place),
        }))} open={open} empty="No mission cards recorded yet." />
      </SectionCard>
      <Lines title="Where missions were flown" empty="No missions were flown." lines={stats.places.map(line => ({
        key: line.name, title: line.name, value: line.flown ? line.flown + " flown" : "Not flown", detail: describePlace(line),
      }))} />
      {!!stats.calledOff && <Text style={s.detail}>{count(stats.calledOff, "mission was", "missions were")} called off.</Text>}
    </>}
    {tab === "assists" && <Lines title="Assists" empty="No assists yet." lines={stats.assists.map(line => ({
      key: line.key, title: line.name, value: count(line.helped, "assist"), detail: describeAssists(line),
    }))} />}
    {tab === "friends" && <OnlineFriends games={games} />}
    {review && <ReviewDialog card={review} close={() => setReview(null)}>
      {profileId && review.record && <FlightEvidence id={review.id} single={!!gameId}
        report={evidence.queryKey === key ? evidence.payload : null}
        loading={evidence.queryKey !== key || (evidence.lastSuccessAt === null && !evidence.error)} failed={!!evidence.error} />}
    </ReviewDialog>}
  </>;
}

const s = StyleSheet.create({
  tabs: { gap: 6 },
  tabRow: { flexDirection: "row", gap: 8 },
  cover: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center", padding: 7, gap: 2,
    borderWidth: 1, borderRadius: 12, borderColor: colors.border.emphasis, backgroundColor: colors.surface.card },
  coverArt: { width: "100%", maxWidth: 180, height: 102 },
  tabTitle: { color: colors.text.primary, fontSize: 16 },
  caption: { color: colors.text.body, fontSize: 12, maxWidth: "100%" },
  tab: { flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center",
    borderWidth: 1, borderRadius: 8, borderColor: colors.border.strong },
  selected: { backgroundColor: colors.accent.primarySoft, borderColor: colors.accent.primary },
  pressed: { opacity: 0.8 },
  detail: { color: colors.text.secondary, fontSize: 13, lineHeight: 18 },
  metric: { color: colors.text.primary, fontSize: 15, fontWeight: "700" },
  evidence: { gap: 7, paddingTop: 8, borderTopWidth: 1, borderColor: colors.border.strong },
});
