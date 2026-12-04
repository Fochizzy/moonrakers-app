import type {
  QuarterlyTrendsScreenPayload,
  QuarterlyTrendsWindow,
} from "@/lib/cloud/analytics/getQuarterlyTrendsScreen";
import { formatElo } from "@/utils/ratingDisplay";

/**
 * Turns a quarter-vs-all-time comparison into plain sentences.
 *
 * Only changes big enough to mean something get called out; everything else
 * reads as steady. Small quarters get a caution up front rather than having
 * every measure suppressed, since a handful of games is still worth reading.
 */

export type InsightTone = "up" | "down" | "steady" | "info";

export type QuarterlyInsight = {
  key: string;
  tone: InsightTone;
  text: string;
};

export type QuarterlyComparisonRow = {
  key: string;
  label: string;
  quarter: string;
  allTime: string;
  /** Whether the quarter is better, worse or level against all time. */
  direction: "better" | "worse" | "same" | "none";
};

/** Thresholds for calling a change real rather than noise. */
const THRESHOLDS = {
  finishScore: 0.08,
  winRatePoints: 0.1,
  winRateSlightPoints: 0.05,
  prestigeIndex: 0.07,
  contractSuccessPoints: 0.05,
  failuresPerGame: 0.25,
  contractsShare: 0.15,
  assistsPerGame: 0.4,
  marginPrestige: 1.5,
  paceRatioUp: 1.25,
  paceRatioDown: 0.75,
  matchupShare: 0.15,
  eloDelta: 1.5,
} as const;

const SMALL_SAMPLE = 3;

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function fixed(value: number, digits = 1): string {
  // 0.50 -> "0.5", 5.00 -> "5".
  return String(Number(value.toFixed(digits)));
}

function ordinal(value: number): string {
  const n = Math.round(value);
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Grammar for "you" versus a named player. */
type Voice = {
  /** "You" / "RevLoki" */
  subject: string;
  /** "Your" / "RevLoki's", to open a sentence. */
  possessive: string;
  /** "your" / "their", mid-sentence once the subject is named. */
  ref: string;
  be: string;
  have: string;
  /** "lose" / "loses" */
  lose: string;
};

function buildVoice(isSelf: boolean, name: string): Voice {
  return isSelf
    ? { subject: "You", possessive: "Your", ref: "your", be: "are", have: "have", lose: "lose" }
    : { subject: name, possessive: `${name}'s`, ref: "their", be: "is", have: "has", lose: "loses" };
}

function lower(text: string): string {
  return text === "You" ? "you" : text;
}

function compareDirection(
  quarter: number | null,
  allTime: number | null,
  higherIsBetter: boolean,
  tolerance: number,
): QuarterlyComparisonRow["direction"] {
  if (quarter === null || allTime === null) return "none";
  const diff = quarter - allTime;
  if (Math.abs(diff) < tolerance) return "same";
  return (diff > 0) === higherIsBetter ? "better" : "worse";
}

/** The side-by-side table: every measure for the quarter and for all time. */
export function buildQuarterlyComparisonRows(
  quarter: QuarterlyTrendsWindow | undefined,
  allTime: QuarterlyTrendsWindow | undefined,
): QuarterlyComparisonRow[] {
  const q = quarter ?? { games: 0, wins: 0 };
  const a = allTime ?? { games: 0, wins: 0 };
  const hasQuarter = (num(q.games) ?? 0) > 0;

  const row = (
    key: string,
    label: string,
    pick: (w: QuarterlyTrendsWindow) => unknown,
    format: (value: number) => string,
    higherIsBetter: boolean | null,
    tolerance: number,
  ): QuarterlyComparisonRow => {
    const qv = hasQuarter ? num(pick(q)) : null;
    const av = num(pick(a));
    return {
      key,
      label,
      quarter: qv === null ? "–" : format(qv),
      allTime: av === null ? "–" : format(av),
      direction:
        higherIsBetter === null ? "none" : compareDirection(qv, av, higherIsBetter, tolerance),
    };
  };

  return [
    row("games", "Games", (w) => w.games, (v) => `${v}`, null, 0),
    row("winRate", "Win rate", (w) => w.winRate, pct, true, THRESHOLDS.winRateSlightPoints),
    row("avgPlace", "Average place", (w) => w.avgPlace, (v) => fixed(v, 2), false, 0.15),
    row("avgPrestige", "Prestige / game", (w) => w.avgPrestige, (v) => fixed(v), true, 0.75),
    row(
      "prestigeIndex",
      "Prestige vs table",
      (w) => w.prestigeIndex,
      (v) => `${v >= 1 ? "+" : ""}${Math.round((v - 1) * 100)}%`,
      true,
      THRESHOLDS.prestigeIndex / 2,
    ),
    row("avgScore", "Score / game", (w) => w.avgScore, (v) => fixed(v), true, 2),
    row("contractsPerGame", "Contracts / game", (w) => w.contractsPerGame, (v) => fixed(v, 2), true, 0.4),
    row("failuresPerGame", "Failures / game", (w) => w.failuresPerGame, (v) => fixed(v, 2), false, 0.15),
    row(
      "contractSuccessRate",
      "Contract success",
      (w) => w.contractSuccessRate,
      pct,
      true,
      0.03,
    ),
    row("assistsPerGame", "Assists given / game", (w) => w.assistsPerGame, (v) => fixed(v, 2), null, 0),
    row(
      "assistPrestigeReceivedPerGame",
      "Assist prestige received",
      (w) => w.assistPrestigeReceivedPerGame,
      (v) => fixed(v, 2),
      null,
      0,
    ),
    row("avgWinMargin", "Winning margin", (w) => w.avgWinMargin, (v) => fixed(v), true, 1),
    row("avgLossDeficit", "Gap when losing", (w) => w.avgLossDeficit, (v) => fixed(v), false, 1),
    row("gamesPerWeek", "Games / week", (w) => w.gamesPerWeek, (v) => fixed(v, 2), null, 0),
  ];
}

export function buildQuarterlyInsights(
  payload: QuarterlyTrendsScreenPayload,
  options: { isSelf: boolean },
): QuarterlyInsight[] {
  const name = payload.playerName || "This player";
  const v = buildVoice(options.isSelf, name);
  const quarterLabel = payload.quarterLabel || "this quarter";
  const thisQuarter = payload.isCurrentQuarter ? "this quarter" : `in ${quarterLabel}`;
  const q = payload.windows?.quarter ?? { games: 0, wins: 0 };
  const a = payload.windows?.allTime ?? { games: 0, wins: 0 };
  const qGames = num(q.games) ?? 0;
  const aGames = num(a.games) ?? 0;
  const insights: QuarterlyInsight[] = [];

  if (aGames === 0) {
    return [
      {
        key: "no-games",
        tone: "info",
        text: `${v.subject} ${v.have}n't finished any games yet, so there is nothing to compare.`,
      },
    ];
  }

  if (qGames === 0) {
    insights.push({
      key: "no-quarter-games",
      tone: "info",
      text: payload.isCurrentQuarter
        ? `${v.subject} ${v.have}n't played in ${quarterLabel} yet. All-time numbers are below; this page fills in after the first game of the quarter.`
        : `${v.subject} didn't play in ${quarterLabel}.`,
    });
    return insights;
  }

  if (qGames < SMALL_SAMPLE) {
    insights.push({
      key: "small-sample",
      tone: "info",
      text: `Only ${plural(qGames, "game")} ${thisQuarter} so far, so treat these as early signals rather than a trend.`,
    });
  }

  // Overall: where they finish, on a 1 (first) to 0 (last) scale.
  const qFinish = num(q.finishScore);
  const aFinish = num(a.finishScore);
  const qPlace = num(q.avgPlace);
  const aPlace = num(a.avgPlace);
  if (qFinish !== null && aFinish !== null && qPlace !== null && aPlace !== null) {
    const diff = qFinish - aFinish;
    const places = `an average place of ${fixed(qPlace, 2)} against ${fixed(aPlace, 2)} all time`;
    if (diff >= THRESHOLDS.finishScore) {
      insights.push({
        key: "overall",
        tone: "up",
        text: `Overall, ${lower(v.subject)} ${v.be} playing better ${thisQuarter} than ${v.ref} all-time norm, with ${places}.`,
      });
    } else if (diff <= -THRESHOLDS.finishScore) {
      insights.push({
        key: "overall",
        tone: "down",
        text: `Overall, ${lower(v.subject)} ${v.be} finishing lower ${thisQuarter} than usual, with ${places}.`,
      });
    } else {
      insights.push({
        key: "overall",
        tone: "steady",
        text: `Overall, ${lower(v.subject)} ${v.be} playing about the same as usual ${thisQuarter}, with ${places}.`,
      });
    }
  }

  // ELO: the quarter's own rating next to the all-time one.
  const eq = payload.elo?.quarter ?? null;
  const ea = payload.elo?.allTime ?? null;
  const eqRating = num(eq?.rating);
  const eaRating = num(ea?.rating);
  if (eqRating !== null) {
    const eqRank = num(eq?.rank);
    const eqOf = num(eq?.rankedPlayers);
    const eaRank = num(ea?.rank);
    const eaOf = num(ea?.rankedPlayers);
    let text = `${v.possessive} ${quarterLabel} rating is ${formatElo(eqRating)}`;
    if (eqRank !== null && eqOf !== null) text += `, ${ordinal(eqRank)} of ${eqOf} for the quarter`;
    if (eaRating !== null) {
      text += `; all time ${lower(v.subject)} ${v.be} at ${formatElo(eaRating)}`;
      if (eaRank !== null && eaOf !== null) text += `, ${ordinal(eaRank)} of ${eaOf}`;
    }
    text += ".";
    let tone: InsightTone = "info";
    if (eqRank !== null && eaRank !== null && eqRank !== eaRank) {
      const moved = Math.abs(eaRank - eqRank);
      const placesWord = moved === 1 ? "place" : "places";
      text +=
        eqRank < eaRank
          ? ` That's ${moved} ${placesWord} higher than ${v.ref} all-time standing.`
          : ` That's ${moved} ${placesWord} lower than ${v.ref} all-time standing.`;
      tone = eqRank < eaRank ? "up" : "down";
    }
    insights.push({ key: "elo", tone, text });

    const qDelta = num(eq?.avgDelta);
    const aDelta = num(ea?.avgDelta);
    if (qDelta !== null && aDelta !== null && Math.abs(qDelta - aDelta) >= THRESHOLDS.eloDelta) {
      const signed = (d: number) => `${d > 0 ? "+" : ""}${fixed(d)}`;
      insights.push({
        key: "elo-delta",
        tone: qDelta > aDelta ? "up" : "down",
        text: `${v.subject} ${v.be} ${qDelta >= 0 ? "gaining" : "losing"} ${fixed(Math.abs(qDelta))} rating points a game ${thisQuarter}, against an all-time average of ${signed(aDelta)} a game.`,
      });
    }
  }

  // Win rate.
  const qWin = num(q.winRate);
  const aWin = num(a.winRate);
  if (qWin !== null && aWin !== null) {
    const record = `${num(q.wins) ?? 0} of ${qGames}`;
    const diff = qWin - aWin;
    if (diff >= THRESHOLDS.winRatePoints) {
      insights.push({
        key: "win-rate",
        tone: "up",
        text: `${v.subject} ${v.be} winning ${pct(qWin)} of games ${thisQuarter} (${record}), up from ${pct(aWin)} all time.`,
      });
    } else if (diff <= -THRESHOLDS.winRatePoints) {
      insights.push({
        key: "win-rate",
        tone: "down",
        text: `${v.subject} ${v.be} winning ${pct(qWin)} of games ${thisQuarter} (${record}), down from ${pct(aWin)} all time.`,
      });
    } else if (Math.abs(diff) >= THRESHOLDS.winRateSlightPoints) {
      insights.push({
        key: "win-rate",
        tone: diff > 0 ? "up" : "down",
        text: `${v.possessive} win rate is slightly ${diff > 0 ? "up" : "down"}: ${pct(qWin)} ${thisQuarter} (${record}) against ${pct(aWin)} all time.`,
      });
    } else {
      insights.push({
        key: "win-rate",
        tone: "steady",
        text: `${v.possessive} win rate is holding steady at about ${pct(qWin)} (${record} ${thisQuarter}).`,
      });
    }
  }

  // Against the quarter before, when there is one.
  const history = Array.isArray(payload.history) ? payload.history : [];
  const index = history.findIndex((entry) => entry.key === payload.quarterKey);
  const previous = index > 0 ? history[index - 1] : null;
  if (previous && (num(previous.games) ?? 0) > 0) {
    const prevWin = num(previous.winRate);
    const prevElo = num(previous.quarterElo);
    const parts: string[] = [];
    if (prevWin !== null && qWin !== null) {
      const word = qWin > prevWin ? "up" : qWin < prevWin ? "down" : "level";
      parts.push(
        word === "level"
          ? `${v.ref} win rate is level at ${pct(qWin)}`
          : `${v.ref} win rate is ${word} from ${pct(prevWin)} to ${pct(qWin)}`,
      );
    }
    if (prevElo !== null && eqRating !== null) {
      parts.push(`${v.ref} quarterly rating went from ${formatElo(prevElo)} to ${formatElo(eqRating)}`);
    }
    if (parts.length) {
      insights.push({
        key: "previous-quarter",
        tone:
          prevWin !== null && qWin !== null
            ? qWin > prevWin
              ? "up"
              : qWin < prevWin
                ? "down"
                : "steady"
            : "info",
        text: `Compared with last quarter (${previous.label}), ${parts.join(", and ")}.`,
      });
    }
  }

  // Prestige, as a share of the table so table size does not skew it.
  const qIdx = num(q.prestigeIndex);
  const aIdx = num(a.prestigeIndex);
  const qPrestige = num(q.avgPrestige);
  if (qIdx !== null && aIdx !== null && qPrestige !== null) {
    const share = (index: number) =>
      index >= 1
        ? `${Math.round((index - 1) * 100)}% above`
        : `${Math.round((1 - index) * 100)}% below`;
    const diff = qIdx - aIdx;
    if (Math.abs(diff) >= THRESHOLDS.prestigeIndex) {
      insights.push({
        key: "prestige",
        tone: diff > 0 ? "up" : "down",
        text: `${v.subject} ${v.be} averaging ${fixed(qPrestige)} prestige a game ${thisQuarter}, ${share(qIdx)} the table average (all time: ${share(aIdx)}).`,
      });
    } else {
      insights.push({
        key: "prestige",
        tone: "steady",
        text: `${v.possessive} prestige pace is steady: ${fixed(qPrestige)} a game, ${share(qIdx)} the table average.`,
      });
    }
  }

  // Contracts: reliability first, then volume.
  const qFail = num(q.failuresPerGame);
  const aFail = num(a.failuresPerGame);
  const qSuccess = num(q.contractSuccessRate);
  const aSuccess = num(a.contractSuccessRate);
  if (qFail !== null && aFail !== null && Math.abs(qFail - aFail) >= THRESHOLDS.failuresPerGame) {
    const fewer = qFail < aFail;
    let text = `Failed missions are ${fewer ? "down" : "up"} to ${fixed(qFail, 2)} a game from ${fixed(aFail, 2)} all time`;
    if (qSuccess !== null && aSuccess !== null) {
      text += `, putting contract success at ${pct(qSuccess)} (all time ${pct(aSuccess)})`;
    }
    insights.push({ key: "failures", tone: fewer ? "up" : "down", text: `${text}.` });
  } else if (
    qSuccess !== null &&
    aSuccess !== null &&
    Math.abs(qSuccess - aSuccess) >= THRESHOLDS.contractSuccessPoints
  ) {
    insights.push({
      key: "failures",
      tone: qSuccess > aSuccess ? "up" : "down",
      text: `Contract success is ${qSuccess > aSuccess ? "up" : "down"} to ${pct(qSuccess)} from ${pct(aSuccess)} all time.`,
    });
  }

  const qContracts = num(q.contractsPerGame);
  const aContracts = num(a.contractsPerGame);
  if (
    qContracts !== null &&
    aContracts !== null &&
    aContracts > 0 &&
    Math.abs(qContracts - aContracts) / aContracts >= THRESHOLDS.contractsShare
  ) {
    const more = qContracts > aContracts;
    insights.push({
      key: "contracts",
      tone: more ? "up" : "down",
      text: `${v.subject} ${v.be} completing ${more ? "more" : "fewer"} contracts: ${fixed(qContracts, 2)} a game against ${fixed(aContracts, 2)} all time.`,
    });
  }

  // Assists: a style change rather than better or worse.
  const qAssist = num(q.assistsPerGame);
  const aAssist = num(a.assistsPerGame);
  if (qAssist !== null && aAssist !== null && Math.abs(qAssist - aAssist) >= THRESHOLDS.assistsPerGame) {
    const more = qAssist > aAssist;
    insights.push({
      key: "assists",
      tone: "info",
      text: `${v.subject} ${v.be} assisting ${more ? "more" : "less"} ${thisQuarter}: ${fixed(qAssist, 2)} assists a game, ${more ? "up" : "down"} from ${fixed(aAssist, 2)}.`,
    });
  }

  // How close the games are.
  const qWinMargin = num(q.avgWinMargin);
  const aWinMargin = num(a.avgWinMargin);
  const qLossGap = num(q.avgLossDeficit);
  const aLossGap = num(a.avgLossDeficit);
  if (qLossGap !== null && aLossGap !== null && Math.abs(qLossGap - aLossGap) >= THRESHOLDS.marginPrestige) {
    const closer = qLossGap < aLossGap;
    insights.push({
      key: "loss-gap",
      tone: closer ? "up" : "down",
      text: `When ${lower(v.subject)} ${v.lose}, it's ${closer ? "closer" : "by more"}: ${fixed(qLossGap)} prestige behind the winner on average, against ${fixed(aLossGap)} all time.`,
    });
  }
  if (qWinMargin !== null && aWinMargin !== null && Math.abs(qWinMargin - aWinMargin) >= THRESHOLDS.marginPrestige) {
    const bigger = qWinMargin > aWinMargin;
    insights.push({
      key: "win-margin",
      tone: bigger ? "up" : "info",
      text: `Wins are ${bigger ? "more comfortable" : "tighter"} ${thisQuarter}: ${fixed(qWinMargin)} prestige clear of second on average, against ${fixed(aWinMargin)} all time.`,
    });
  }

  // How often they play.
  const qPace = num(q.gamesPerWeek);
  const aPace = num(a.gamesPerWeek);
  if (qPace !== null && aPace !== null && aPace > 0) {
    const ratio = qPace / aPace;
    const soFar = payload.isCurrentQuarter ? " so far" : "";
    if (ratio >= THRESHOLDS.paceRatioUp) {
      insights.push({
        key: "pace",
        tone: "info",
        text: `${v.subject} ${v.be} playing more often ${thisQuarter}${soFar}: about ${fixed(qPace, 2)} games a week, against ${fixed(aPace, 2)} all time.`,
      });
    } else if (ratio <= THRESHOLDS.paceRatioDown) {
      insights.push({
        key: "pace",
        tone: "info",
        text: `${v.subject} ${v.be} playing less often ${thisQuarter}${soFar}: about ${fixed(qPace, 2)} games a week, against ${fixed(aPace, 2)} all time.`,
      });
    }
  }

  // Matchups that moved the most, needing at least two shared games this quarter.
  const matchups = (Array.isArray(payload.opponents) ? payload.opponents : [])
    .filter((o) => (num(o.quarterGames) ?? 0) >= 2 && (num(o.allTimeGames) ?? 0) > 0)
    .map((o) => {
      const qShare = (num(o.quarterAhead) ?? 0) / (num(o.quarterGames) ?? 1);
      const aShare = (num(o.allTimeAhead) ?? 0) / (num(o.allTimeGames) ?? 1);
      return { ...o, qShare, aShare, diff: qShare - aShare };
    });
  const best = [...matchups].sort((x, y) => y.diff - x.diff)[0];
  const worst = [...matchups].sort((x, y) => x.diff - y.diff)[0];
  const describeMatchup = (m: NonNullable<typeof best>) =>
    `Against ${m.name}, ${lower(v.subject)} finished ahead ${m.quarterAhead} of ${m.quarterGames} times ${thisQuarter} (${pct(m.qShare)}), compared with ${pct(m.aShare)} all time.`;
  if (best && best.diff >= THRESHOLDS.matchupShare) {
    insights.push({ key: "matchup-up", tone: "up", text: describeMatchup(best) });
  }
  if (worst && worst !== best && worst.diff <= -THRESHOLDS.matchupShare) {
    insights.push({ key: "matchup-down", tone: "down", text: describeMatchup(worst) });
  }

  return insights;
}
