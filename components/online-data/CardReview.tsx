import React, { useMemo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import {
  canonicalFlightCardId, flightCardArtForId, flightCardById, flightCards, type CardKind, type FlightCard,
} from "@moonrakers/analytics-contract";

import { desktopLayout } from "@/components/web/desktopLayout";
import ActionButton from "@/components/ui/ActionButton";
import { CardArtworkDialog, CardPicture } from "@/components/ui/CardArtwork";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import type { ArmoryLine } from "@/lib/online-data/onlineGameStats";
import { colors } from "@/theme/colors";
import { count } from "./OnlineLines";

export type ReviewCard = {
  id: string;
  name: string;
  art: string | null;
  reference?: FlightCard;
  record?: ArmoryLine;
  summary?: string;
  detail?: string;
};

export function armoryCard(record: ArmoryLine): ReviewCard {
  const art = flightCardArtForId(record.id);
  const id = canonicalFlightCardId({ card: record.id, section: "", name: record.name });
  return { id: record.id, name: record.name, art, reference: id ? flightCardById.get(id) : undefined, record };
}

const fromGuide = (reference: FlightCard): ReviewCard => ({
  id: reference.id, name: reference.name, art: reference.art, reference,
});

function OwnerResult({ line }: { line: ArmoryLine }) {
  if (!line.ownersWithResult) {
    return <Text style={s.muted}>{line.owners ? "No recorded winner for these acquisitions" : "No recorded owners"}</Text>;
  }
  const pct = Math.round(100 * line.ownersWon / line.ownersWithResult);
  return <View style={s.outcome}>
    <Text style={s.muted}>Owners won {line.ownersWon} of {count(line.ownersWithResult, "player-game")} ({pct}%)</Text>
    <View style={s.track} aria-hidden><View style={[s.fill, { width: `${pct}%` }]} /></View>
  </View>;
}

function CardRow({ card, open, readable }: { card: ReviewCard; open: (card: ReviewCard) => void; readable: boolean }) {
  const { record, reference } = card;
  return <Pressable accessibilityRole="button" accessibilityLabel={"Review " + card.name}
    accessibilityHint={reference?.ability}
    onPress={() => open(card)} style={({ pressed }) => [s.row, readable && s.readableRow, pressed && s.pressed]}>
    <View style={readable ? s.readableImage : s.imageFrame}>
      <CardPicture label={card.name} uri={card.art} description={reference?.ability} full={readable} style={readable ? undefined : s.thumb} />
    </View>
    <View style={readable ? s.readableCopy : s.copy}>
      <Text variant="button" style={s.cardName}>{card.name}</Text>
      {reference && <Text style={s.muted}>{reference.kind} · {reference.cost}</Text>}
      {record ? <>
        <Text style={s.figure}>{record.bought} bought · {record.gained} gained free</Text>
        <OwnerResult line={record} />
      </> : card.summary ? <Text style={s.figure}>{card.summary}</Text> : null}
      {card.detail && <Text style={s.muted}>{card.detail}</Text>}
      {readable && <Text style={s.link}>{record ? "Open card and game details" : "Open card"}</Text>}
    </View>
    {!readable && <Text style={s.arrow} aria-hidden>›</Text>}
  </Pressable>;
}

export function ReviewList({ cards, open, empty, readable = false }: {
  cards: ReviewCard[]; open: (card: ReviewCard) => void; empty: string; readable?: boolean;
}) {
  const [limit, setLimit] = useState(6);
  return <>
    {!cards.length && <Text style={s.muted}>{empty}</Text>}
    {cards.length > 0 && <View {...desktopLayout("cards")} style={s.list}>
      {cards.slice(0, limit).map(card => <CardRow key={card.id} card={card} open={open} readable={readable} />)}
    </View>}
    {cards.length > limit && <ActionButton title={"Show " + Math.min(6, cards.length - limit) + " more"}
      variant="ghost" onPress={() => setLimit(limit + 6)} />}
  </>;
}

export function ArmoryReview({ kind, cards, open, historyLoaded = true }: {
  kind: CardKind; cards: ReviewCard[]; open: (card: ReviewCard) => void; historyLoaded?: boolean;
}) {
  const [browse, setBrowse] = useState(false);
  const [search, setSearch] = useState("");
  const { width } = useWindowDimensions();
  const guide = browse || !cards.length;
  const noun = kind === "Crew" ? "crew cards" : "ship parts";
  const all = useMemo(() => {
    if (!guide) return cards;
    const observedIds = new Set(cards.map(card => card.reference?.id ?? card.id));
    return [...cards, ...flightCards.filter(card => card.kind === kind && !observedIds.has(card.id)).map(fromGuide)];
  }, [guide, cards, kind]);
  const term = search.trim().toLowerCase();
  const filtered = all.filter(card => card.name.toLowerCase().includes(term));
  return <SectionCard plainTitle style={width < 600 ? s.phonePanel : undefined} title={kind === "Crew" ? "Crew review" : "Ship-part review"}>
    <View style={s.toolbar}>
      <Text style={[s.muted, s.flex]}>{guide ? "Card guide" : "In your game logs"} · {count(all.length, "card")}</Text>
      {!!cards.length && <Pressable accessibilityRole="button" style={s.switcher}
        onPress={() => { setBrowse(!browse); setSearch(""); }}>
        <Text style={s.link}>{guide ? "Show recorded cards" : "Browse all " + noun}</Text>
      </Pressable>}
    </View>
    {!cards.length && historyLoaded && <Text style={s.muted}>No {noun} recorded here yet. Browse their costs and abilities below.</Text>}
    {(guide || all.length > 6) && <TextInput
      accessibilityLabel={"Search " + noun} placeholder={"Search " + noun} value={search}
      onChangeText={setSearch} autoCorrect={false} autoCapitalize="none"
      placeholderTextColor={colors.text.muted} style={s.search} />}
    <ReviewList key={String(guide) + "/" + term} cards={filtered} open={open} readable empty={"No " + noun + " match your search."} />
  </SectionCard>;
}

function Fact({ label, value }: { label: string; value: string | number }) {
  return <View style={s.fact}><Text style={s.muted}>{label}</Text><Text style={s.factValue}>{value}</Text></View>;
}

export function ReviewDialog({ card, close, children }: { card: ReviewCard; close: () => void; children?: ReactNode }) {
  const { reference, record } = card;
  return <CardArtworkDialog title={card.name} uri={card.art} description={reference?.ability} onClose={close}>
    {reference && <Text style={s.figure}>{reference.kind} · {reference.cost}</Text>}
    {record && <View style={s.details}>
      <Text variant="sectionTitle">In the game log</Text>
      <Fact label="Armory appearances" value={record.seen} />
      <Fact label="Bought" value={record.bought} />
      <Fact label="Bought by you" value={record.boughtByMe} />
      <Fact label="Gained free" value={record.gained} />
      <Fact label="Cleared from the Armory" value={record.cleared} />
      <Fact label="Still in the Armory at log end" value={record.left} />
      <Fact label="Average paid" value={record.price == null ? "No price recorded" : count(record.price, "credit")} />
      <OwnerResult line={record} />
      {!!record.ownersWithResult && <Text style={s.muted}>Each player who acquired this card counts once per game with a known winner.</Text>}
      {record.owners > record.ownersWithResult && <Text style={s.muted}>{count(record.owners - record.ownersWithResult, "owner result")} unknown.</Text>}
    </View>}
    {card.summary && <Text style={s.figure}>{card.summary}</Text>}
    {card.detail && <Text style={s.ability}>{card.detail}</Text>}
    {children}
  </CardArtworkDialog>;
}

const s = StyleSheet.create({
  list: { gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11,
    borderTopWidth: 1, borderColor: colors.border.strong },
  phonePanel: { marginHorizontal: -16, paddingHorizontal: 8 },
  readableRow: { flexWrap: "wrap", alignItems: "center", rowGap: 12, columnGap: 20, paddingVertical: 16 },
  readableImage: { flexBasis: 340, flexGrow: 1, flexShrink: 1, maxWidth: 420, minWidth: 0,
    backgroundColor: colors.surface.overlay, borderRadius: 8, overflow: "hidden" },
  readableCopy: { flexBasis: 250, flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 7 },
  imageFrame: { width: 86, minHeight: 88, justifyContent: "center", alignItems: "center",
    backgroundColor: colors.surface.overlay, borderRadius: 7 },
  thumb: { width: 86, height: 94 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  cardName: { fontSize: 16, color: colors.text.primary },
  muted: { fontSize: 13, lineHeight: 18, color: colors.text.secondary },
  ability: { fontSize: 17, lineHeight: 25, color: colors.text.primary },
  figure: { fontSize: 13, lineHeight: 18, fontWeight: "700", color: colors.accent.signal },
  arrow: { fontSize: 22, color: colors.text.secondary },
  outcome: { gap: 5, maxWidth: 300, paddingVertical: 2 },
  track: { height: 5, backgroundColor: colors.surface.elevated, borderRadius: 3, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.accent.signal },
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  flex: { flexGrow: 1 },
  switcher: { minHeight: 42, justifyContent: "center" },
  link: { fontSize: 14, fontWeight: "700", color: colors.text.label },
  search: { color: colors.text.primary, minHeight: 44, paddingHorizontal: 12,
    borderWidth: 1, borderColor: colors.border.emphasis, borderRadius: 8 },
  details: { gap: 7 },
  fact: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
  factValue: { fontSize: 14, fontWeight: "700", color: colors.text.primary, fontVariant: ["tabular-nums"] },
  pressed: { backgroundColor: colors.interaction.pressed },
});
