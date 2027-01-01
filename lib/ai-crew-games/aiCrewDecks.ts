import { sectorName } from "@moonrakers/analytics-contract";

import { concessionAt, didYouWin, type AiCrewGameSummary } from "@/lib/ai-crew-games/aiCrewRecord";
import type { DeckGrade, DeckGradeLetter, DeckTrait, OnlineDeckGrades } from "@/lib/online-game/onlineDeckGrades";
import type { OnlineGameLog } from "@/lib/online-game/onlineGameLog";
import { OnlineGameError, fetchOnlineGameResult, type OnlineGameTurn } from "@/lib/online-game/onlineGameResult";

// Deck grades and coaching for the AI crew games page. Like the rest of that
// page, it reads AI crew games only and nothing outside the page reads it.

export type AiCrewDeckGame = {
  game: AiCrewGameSummary;
  code: string;
  turns: OnlineGameTurn[];
  log: OnlineGameLog | null;
  decks: OnlineDeckGrades | null;
};

// --- grades of games saved before they came with the game ----------------------------

const MOST_LOOKUPS = 30;
const AT_ONCE = 3;
/** What the table answered since the app started. null: it has no grades for that game. */
const answers = new Map<string, OnlineDeckGrades | null>();

/** The grades saved with a game, or the table's own. null when neither has them. */
export async function findDeckGrades(
  { code, game, decks }: Pick<AiCrewDeckGame, "code" | "game" | "decks">,
  fetchImpl: typeof fetch = fetch,
): Promise<OnlineDeckGrades | null> {
  if (decks) return decks;
  const known = answers.get(game.gameId);
  if (known !== undefined) return known;
  try {
    const found = (await fetchOnlineGameResult({ code, gameId: game.gameId }, fetchImpl)).decks ?? null;
    answers.set(game.gameId, found);
    return found;
  } catch (error) {
    // A table that is gone stays gone. Anything else is worth another try later.
    if (error instanceof OnlineGameError && error.code === "not-found") answers.set(game.gameId, null);
    return null;
  }
}

/** Fills in missing grades for the newest games, a few at a time. */
export async function addDeckGrades(
  games: readonly AiCrewDeckGame[],
  fetchImpl: typeof fetch = fetch,
): Promise<AiCrewDeckGame[]> {
  const filled = [...games];
  const missing = filled.flatMap((entry, index) => (entry.decks ? [] : [index])).slice(0, MOST_LOOKUPS);
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let index = missing.shift(); index !== undefined; index = missing.shift()) {
      const entry = filled[index]!;
      filled[index] = { ...entry, decks: await findDeckGrades(entry, fetchImpl) };
    }
  }));
  return filled;
}

// --- your decks next to theirs -------------------------------------------------------

/** Seats the AI had from the start. A seat it took over was built by a person. */
const aiSeats = (game: AiCrewGameSummary) => game.players.filter((player) => player.ai).map((player) => player.seat);

const average = (values: readonly number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

export type DeckMoment = "half" | "end";

export type AiCrewDeckRow = {
  game: AiCrewGameSummary;
  won: boolean;
  you: Record<DeckMoment, DeckGrade | null>;
  /** The best AI deck at each point. */
  ai: Record<DeckMoment, DeckGrade | null>;
};

export function buildDeckReview(games: readonly AiCrewDeckGame[]) {
  const scores = { half: { you: [] as number[], ai: [] as number[] }, end: { you: [] as number[], ai: [] as number[] } };
  const rows: AiCrewDeckRow[] = [];
  for (const { game, decks } of games) {
    // After you conceded, the deck in your seat was no longer yours.
    if (!decks || concessionAt(game, game.seat)) continue;
    const you = decks.seats[game.seat];
    const ai = aiSeats(game).flatMap((seat) => decks.seats[seat] ?? []);
    if (!you || !ai.length) continue;
    const row: AiCrewDeckRow = { game, won: didYouWin(game), you: { half: you.half, end: you.end }, ai: { half: null, end: null } };
    for (const when of ["half", "end"] as const) {
      const grades = ai.flatMap((seat) => seat[when] ?? []);
      row.ai[when] = [...grades].sort((a, b) => b.score - a.score)[0] ?? null;
      const mine = you[when];
      if (!mine || !grades.length) continue;
      scores[when].you.push(mine.score);
      scores[when].ai.push(average(grades.map((grade) => grade.score)) ?? 0);
    }
    rows.push(row);
  }
  const letters = (["A", "B", "C", "D", "F"] as DeckGradeLetter[]).flatMap((grade) => {
    const played = rows.filter((row) => row.you.half?.grade === grade);
    return played.length ? [{ grade, games: played.length, wins: played.filter((row) => row.won).length }] : [];
  });
  return {
    rows,
    ungraded: games.length - rows.length,
    half: { you: average(scores.half.you), ai: average(scores.half.ai) },
    end: { you: average(scores.end.you), ai: average(scores.end.ai) },
    /** Your record by the grade your deck had halfway. */
    letters,
  };
}

export const DECK_TRAIT_LABELS: Record<DeckTrait, string> = {
  crew: "crew",
  flex: "crew that do two jobs",
  parts: "ship parts",
  upgraded: "upgraded cards",
  engine: "Actions and card draw",
  blocks: "blocking hazards",
  damage: "Damage",
  dead: "few dead cards",
};

export const count = (amount: number, one: string, many = `${one}s`) => `${amount} ${amount === 1 ? one : many}`;

/** "17 cards, 4 crew, 2 ship parts, 3 upgraded" */
export function describeDeck(deck: DeckGrade) {
  return [
    count(deck.cards, "card"),
    `${deck.crew} crew`,
    count(deck.parts, "ship part"),
    `${deck.upgraded} upgraded`,
  ].join(", ");
}

/** "Best at crew, weakest at upgraded cards", next to the others at the table. */
export function describeDeckEdge({ ahead, behind }: Pick<DeckGrade, "ahead" | "behind">) {
  const words = [
    ...(ahead ? [`best at ${DECK_TRAIT_LABELS[ahead]}`] : []),
    ...(behind ? [`weakest at ${behind === "dead" ? "dead cards" : DECK_TRAIT_LABELS[behind]}`] : []),
  ].join(", ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : null;
}

// --- coaching ------------------------------------------------------------------------

/** The mission that opens the last sector. Its name, and the sector's, come with each game's log. */
const OPENING_MISSION = "c-no-anomaly-detected";
const LEAST_GAMES = 3;
const MOST_TIPS = 3;

type Topic = {
  key: string;
  title: string;
  /** What the numbers count. */
  measure: string;
  /** Averages in the games between people and AI crews finished by January 1, 2027: 16 people who won, 11 who lost. */
  won: number;
  lost: number;
  share?: true;
  /** What to do about it. */
  tip: string;
};

// Only things that set the winners apart there, and that hold in 1,500 simulated
// games or in who flew in the last sector. Measured again when there are more games.
const TOPICS = {
  crew: {
    key: "crew", title: "Crew", measure: "Crew cards halfway", won: 4.5, lost: 2.91,
    tip: "Buy crew early. Four or more halfway is what wins.",
  },
  flex: {
    key: "flex", title: "Crew that do two jobs", measure: "Halfway", won: 0.88, lost: 0.45,
    tip: "Look for crew who also fill a need, like Ada Massa and Moro Mada. They finish missions you are one card short of.",
  },
  upgraded: {
    key: "upgraded", title: "Upgraded cards", measure: "+ and x cards halfway", won: 4.63, lost: 2.27,
    tip: "Spend spare credits on + and x cards. People who lost had half as many as people who won.",
  },
  engine: {
    key: "engine", title: "Actions and card draw", measure: "For every ten cards", won: 11.18, lost: 10.41,
    tip: "Pair cards that give Actions with cards that draw. Either one alone runs dry.",
  },
  damage: {
    key: "damage", title: "Damage in your deck", measure: "Points for every ten cards", won: 0.51, lost: 0.75,
    tip: "Leave extra Damage cards in the supply unless a mission you want needs them.",
  },
  base: {
    key: "base", title: "Turns at base", measure: "Share of your turns", won: 0.09, lost: 0.21, share: true,
    tip: "Fly when you can, alone or with an ally. AI crews stay at base far too often, and that is your chance to pull ahead.",
  },
  last: {
    key: "last", title: "", measure: "Share of your turns once it is open", won: 0.67, lost: 0.47, share: true,
    tip: "Be the one to open it: that mission always pays a prototype card too. Then keep flying there. Whoever flew the most missions there won 27 of 31 games.",
  },
} as const satisfies Record<string, Topic>;

export type CoachingTip = {
  key: string;
  title: string;
  measure: string;
  you: string;
  winners: string;
  ai: string | null;
  tip: string;
};

type Measured = { you: number[]; ai: number[] };

/** Your turns in the sector the opening mission unlocks, as a share of all your turns from then on. */
function lastSector({ log, turns, game }: AiCrewDeckGame) {
  const opened = log?.missions.find((mission) => mission.mission === OPENING_MISSION && mission.outcome === "success");
  if (!log || !opened) return null;
  const flown = log.missions.filter((mission) => mission.turn > opened.turn && mission.place === opened.place &&
    mission.mission !== OPENING_MISSION && mission.outcome !== "called-off");
  const share = (seat: number) => {
    const after = turns.filter((turn) => turn.seat === seat && turn.n > opened.turn).length;
    return after ? flown.filter((mission) => mission.leader === seat).length / after : null;
  };
  return { place: opened.place, you: share(game.seat), ai: aiSeats(game).flatMap((seat) => share(seat) ?? []) };
}

export function buildCoaching(games: readonly AiCrewDeckGame[]) {
  const found: Record<keyof typeof TOPICS, Measured> = {
    crew: { you: [], ai: [] }, flex: { you: [], ai: [] }, upgraded: { you: [], ai: [] }, engine: { you: [], ai: [] },
    damage: { you: [], ai: [] }, base: { you: [], ai: [] }, last: { you: [], ai: [] },
  };
  let place: string | null = null;
  const finished = games.filter(({ game }) => !concessionAt(game, game.seat) && game.players.some((player) => player.ai));
  for (const entry of finished) {
    const { game, decks, turns } = entry;
    const half = (seat: number) => decks?.seats[seat]?.half ?? null;
    const mine = half(game.seat);
    for (const key of ["crew", "flex", "upgraded", "engine", "damage"] as const) {
      if (!mine) break;
      found[key].you.push(mine[key]);
      found[key].ai.push(...aiSeats(game).flatMap((seat) => half(seat)?.[key] ?? []));
    }
    const atBase = (seat: number) => {
      const own = turns.filter((turn) => turn.seat === seat);
      return own.length ? own.filter((turn) => turn.action === "base").length / own.length : null;
    };
    const base = atBase(game.seat);
    if (base !== null) {
      found.base.you.push(base);
      found.base.ai.push(...aiSeats(game).flatMap((seat) => atBase(seat) ?? []));
    }
    const last = lastSector(entry);
    if (last && last.you !== null) {
      place ??= last.place;
      found.last.you.push(last.you);
      found.last.ai.push(...last.ai);
    }
  }

  const tips = (Object.keys(TOPICS) as (keyof typeof TOPICS)[]).flatMap((key) => {
    const topic: Topic = TOPICS[key];
    const you = average(found[key].you);
    if (you === null || found[key].you.length < LEAST_GAMES || (key === "last" && !place)) return [];
    const show = (value: number) => (topic.share ? `${Math.round(value * 100)}%` : String(Math.round(value * 10) / 10));
    const ai = average(found[key].ai);
    const tip: CoachingTip = {
      key, title: key === "last" ? `Missions in ${sectorName(place) ?? place}` : topic.title, measure: topic.measure,
      you: show(you), winners: show(topic.won), ai: ai === null ? null : show(ai), tip: topic.tip,
    };
    // 0: where the winners were. 1: where the people who lost were.
    return [{ tip, short: (topic.won - you) / (topic.won - topic.lost) }];
  });
  return {
    games: finished.length,
    needed: Math.max(0, LEAST_GAMES - finished.length),
    work: tips.filter((entry) => entry.short >= 0.5).sort((a, b) => b.short - a.short).slice(0, MOST_TIPS).map((entry) => entry.tip),
    keep: tips.filter((entry) => entry.short <= 0.25).sort((a, b) => a.short - b.short).slice(0, MOST_TIPS).map((entry) => entry.tip),
  };
}
