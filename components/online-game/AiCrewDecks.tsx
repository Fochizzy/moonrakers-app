import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import {
  buildCoaching,
  buildDeckReview,
  count,
  describeDeck,
  describeDeckEdge,
  findDeckGrades,
  type AiCrewDeckGame,
  type AiCrewDeckRow,
  type CoachingTip,
} from "@/lib/ai-crew-games/aiCrewDecks";
import { concessionAt, rankSeats, winningName, type AiCrewGameSummary } from "@/lib/ai-crew-games/aiCrewRecord";
import type { DeckGrade, OnlineDeckGrades } from "@/lib/online-game/onlineDeckGrades";
import type { OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import { colors as themeColors } from "@/theme/colors";
import { formatShortDate } from "@/utils/formatters";

const HOW_GRADED =
  "Each deck is graded against the decks AI crews have at the same point of a game. Halfway is when somebody has 40% of the prestige needed to win. " +
  "The results screen at the table compares with all finished decks, so its grade can differ.";

/** One deck's grade with its label under it. */
function Grade({ deck, label }: { deck: DeckGrade | null; label: string }) {
  return (
    <View style={styles.grade} accessible accessibilityLabel={`${label}: ${deck ? `${deck.grade}, ${deck.score} out of 100` : "no grade"}`}>
      <Text style={[styles.letter, deck && deck.grade <= "B" && styles.good]}>{deck?.grade ?? "-"}</Text>
      <Text style={styles.caption}>{label}</Text>
    </View>
  );
}

/** Every deck in one game: its grades and what it was made of. */
export function GameDeckGrades({ game, result }: { game: AiCrewGameSummary; result: OnlineGameResult }) {
  const [decks, setDecks] = useState<OnlineDeckGrades | null | undefined>(result.decks);

  useEffect(() => {
    let active = true;
    void findDeckGrades({ game, code: result.code, decks: result.decks ?? null }).then((found) => {
      if (active) setDecks(found);
    });
    return () => {
      active = false;
    };
  }, [game, result]);

  return (
    <SectionCard title="Deck grades against AI" subtitle={decks ? HOW_GRADED : undefined} plainTitle>
      {decks ? null : (
        <Text style={styles.body}>
          {decks === undefined ? "Getting the grades..." : "There are no deck grades for this game."}
        </Text>
      )}
      {decks
        ? rankSeats(game).map((player) => {
            const deck = decks.seats[player.seat];
            if (!deck) return null;
            const edge = describeDeckEdge(deck.end);
            const replaced = concessionAt(game, player.seat)?.mode === "ai";
            return (
              <View key={player.seat} style={styles.row}>
                <View style={styles.copy}>
                  <Text style={styles.name}>
                    {player.seat === game.seat ? "You" : player.name}
                    {replaced ? " / AI" : ""}
                  </Text>
                  <Text style={styles.body}>{describeDeck(deck.end)}</Text>
                  {edge ? <Text style={styles.detail}>{edge}</Text> : null}
                </View>
                <Grade deck={deck.half} label="Halfway" />
                <Grade deck={deck.end} label="End" />
              </View>
            );
          })
        : null}
    </SectionCard>
  );
}

const scoreLine = ({ you, ai }: { you: number | null; ai: number | null }) =>
  you === null || ai === null ? null : `You ${Math.round(you)}, AI crews ${Math.round(ai)}`;

function describeDeckGame({ game, won, ai }: AiCrewDeckRow) {
  const best = [ai.half && `${ai.half.grade} halfway`, ai.end && `${ai.end.grade} at the end`].filter(Boolean).join(", ");
  return { title: won ? "You won" : `${winningName(game)} won`, best: `${formatShortDate(game.finishedAt)}. Best AI deck: ${best}` };
}

/** Your decks next to the AI's, over all games. */
export function DeckReview({ games, onOpen }: { games: readonly AiCrewDeckGame[]; onOpen: (gameId: string) => void }) {
  const review = buildDeckReview(games);
  if (!review.rows.length) {
    return (
      <SectionCard>
        <Text style={styles.body}>None of these games have deck grades yet. New ones will.</Text>
      </SectionCard>
    );
  }
  const scores = [
    { key: "half", title: "Halfway", value: scoreLine(review.half) },
    { key: "end", title: "At the end", value: scoreLine(review.end) },
  ].filter((line) => line.value);
  return (
    <>
      <SectionCard title="Your decks against the AI" subtitle={HOW_GRADED} plainTitle>
        {scores.map((line) => (
          <View key={line.key} style={styles.line} accessible>
            <Text style={styles.name}>{line.title}</Text>
            <Text style={styles.value}>{line.value}</Text>
          </View>
        ))}
        <Text style={styles.detail}>Average scores out of 100. An average AI deck has 50.</Text>
      </SectionCard>

      {review.letters.length ? (
        <SectionCard title="Results by your grade halfway" plainTitle>
          {review.letters.map((line) => (
            <View key={line.grade} style={styles.line} accessible>
              <Text style={[styles.name, line.grade <= "B" && styles.good]}>{line.grade}</Text>
              <Text style={styles.value}>
                {count(line.wins, "win")} in {count(line.games, "game")}
              </Text>
            </View>
          ))}
        </SectionCard>
      ) : null}

      <SectionCard title="Grades by game" plainTitle>
        {review.rows.map((row) => {
          const { title, best } = describeDeckGame(row);
          return (
            <Pressable
              key={row.game.id}
              accessibilityRole="button"
              accessibilityLabel={`${title}. Your deck: ${row.you.half?.grade ?? "no grade"} halfway, ${row.you.end?.grade ?? "no grade"} at the end. ${best}`}
              onPress={() => onOpen(row.game.gameId)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.copy}>
                <Text style={styles.name}>{title}</Text>
                <Text style={styles.detail}>{best}</Text>
              </View>
              <Grade deck={row.you.half} label="Halfway" />
              <Grade deck={row.you.end} label="End" />
            </Pressable>
          );
        })}
        {review.ungraded ? (
          <Text style={styles.detail}>{count(review.ungraded, "game has", "games have")} no deck grade to compare.</Text>
        ) : null}
      </SectionCard>
    </>
  );
}

function Tips({ title, tips, empty }: { title: string; tips: CoachingTip[]; empty?: string }) {
  if (!tips.length && !empty) return null;
  return (
    <SectionCard title={title} plainTitle>
      {tips.length ? null : <Text style={styles.body}>{empty}</Text>}
      {tips.map((tip) => (
        <View key={tip.key} style={styles.tip}>
          <Text style={styles.name}>{tip.title}</Text>
          <View style={styles.numbers} accessible>
            {[["You", tip.you], ["People who won", tip.winners], ...(tip.ai ? [["AI crews", tip.ai]] : [])].map(([who, value]) => (
              <View key={who} style={styles.number}>
                <Text style={styles.letter}>{value}</Text>
                <Text style={styles.caption}>{who}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.detail}>{tip.measure}</Text>
          <Text style={styles.body}>{tip.tip}</Text>
        </View>
      ))}
    </SectionCard>
  );
}

/** What to change, and what to keep doing, to beat AI crews. */
export function Coaching({ games }: { games: readonly AiCrewDeckGame[] }) {
  const { work, keep, needed, games: played } = buildCoaching(games);
  if (needed) {
    return (
      <SectionCard>
        <Text style={styles.body}>Coaching starts after 3 finished games. Play {needed} more.</Text>
      </SectionCard>
    );
  }
  return (
    <>
      <Tips title="Work on" tips={work} empty="Nothing stands out. You play like the people who beat the AI." />
      <Tips title="Keep doing" tips={keep} />
      <Text style={styles.detail}>
        Your averages over {count(played, "game")}, next to people in 16 games they won against AI crews, and the AI
        crews at your own tables.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  copy: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: themeColors.text.primary, fontSize: 16, fontWeight: "700" },
  body: { color: themeColors.text.body, fontSize: 14, lineHeight: 20 },
  detail: { color: themeColors.text.secondary, fontSize: 13, lineHeight: 18 },
  value: { color: themeColors.text.body, fontSize: 14, fontVariant: ["tabular-nums"] },
  row: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: themeColors.border.subtle,
  },
  line: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  grade: { minWidth: 48, alignItems: "center" },
  letter: { color: themeColors.text.primary, fontSize: 20, lineHeight: 26, fontWeight: "800", fontVariant: ["tabular-nums"] },
  good: { color: themeColors.accent.signal },
  caption: { color: themeColors.text.secondary, fontSize: 12, lineHeight: 16 },
  pressed: { opacity: 0.7 },
  tip: { gap: 6, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: themeColors.border.subtle },
  numbers: { flexDirection: "row", gap: 20 },
  number: { minWidth: 56, gap: 0 },
});
