import { applyTurnPrestige, groupRoundsByTurn, type Round } from "@/engine/gameEngine";
import { resolveTargetOutcome } from "@/engine/concessions";
import { createWinChanceModel, type RacePlayer, type WinChanceParams } from "@/engine/winChance";
import { WIN_CHANCE_FIT, WIN_CHANCE_SPREAD } from "@/engine/winChanceParams";
import { isPlayableTurnMetaType } from "@/utils/headToHeadMission";
import { normalizeReplayRounds } from "@/utils/roundReplay";

export const DEFAULT_COACH_TARGET = 15;
export const MAX_TURNING_POINTS = 3;
/**
 * How far stated chances were from what happened on ten real games held back
 * from the fit (9 points on all ten, 7 on the nine with consistent logs).
 */
export const MEASURED_GAP = 0.09;
/** Swings smaller than this many points are not worth calling a turning point. */
export const MIN_TURNING_POINT_COST = 1;
/**
 * A game's list holds only swings a reader would call deciding, plus the largest.
 * Two blind raters backed most larger swings and few smaller ones.
 */
const DECIDING_COST = 12;
const DECIDING_GAIN = 8;

export type CoachStatus = "ready" | "no_turn_prestige" | "no_turns" | "unsupported";

export type CoachInput = {
  players?: readonly { id: string; startOrder?: number | null }[] | null;
  rounds?: readonly unknown[] | null;
  targetPrestige?: number | null;
  winnerId?: string | null;
  endReason?: string | null;
  concessions?: readonly { playerId: string; turnsPlayed: number; order?: number }[] | null;
};

export type CoachStep = {
  step: number;
  turnId: string | null;
  actorId: string | null;
  prestige: Record<string, number>;
  chances: Record<string, number>;
  low: Record<string, number>;
  high: Record<string, number>;
  final: boolean;
};

export type TurningPointKind =
  | "lost_prestige"
  | "failed_contract"
  | "shared_prestige"
  | "no_prestige"
  | "slow_turn"
  | "big_turn";

export type TurningPoint = {
  step: number;
  turnId: string;
  actorId: string;
  /** Points of win chance the turn cost the player who took it. Negative is a gain. */
  cost: number;
  /** Their chance (0..1) before the turn and once it was fully scored. */
  before: number;
  after: number;
  kind: TurningPointKind;
};

export type RivalAssist = {
  step: number;
  turnId: string;
  fromId: string;
  toId: string;
  prestige: number;
  /** Points of win chance the shared prestige handed over. */
  gift: number;
  toWinner: boolean;
};

export type CoachReport = {
  status: CoachStatus;
  target: number;
  targetAssumed: boolean;
  /** Turns where someone stood at the target but play went on, so the log is in doubt. */
  playedPastTargetSteps: number[];
  steps: CoachStep[];
  turningPoints: Record<string, TurningPoint[]>;
  /** The losers' costliest turns, or anyone's while no winner is known. */
  gameTurningPoints: TurningPoint[];
  /** The winner's turns that gained the most, or anyone's while no winner is known. Cost is negative. */
  gameBigTurns: TurningPoint[];
  rivalAssists: RivalAssist[];
};

type Turn = {
  id: string;
  actorId: string;
  before: Record<string, number>;
  after: Record<string, number>;
  main: Round;
  rows: Round[];
};

function doubt(chance: number): number {
  return MEASURED_GAP * 2 * Math.sqrt(Math.max(0, chance * (1 - chance)));
}

function emptyReport(status: CoachStatus, target: number, targetAssumed: boolean): CoachReport {
  return {
    status, target, targetAssumed, playedPastTargetSteps: [],
    steps: [], turningPoints: {}, gameTurningPoints: [], gameBigTurns: [], rivalAssists: [],
  };
}

function readTurns(rounds: readonly Round[], playerIds: readonly string[]): Turn[] {
  const running: Record<string, number> = Object.fromEntries(playerIds.map((id) => [id, 0]));
  const turns: Turn[] = [];
  for (const group of groupRoundsByTurn(rounds)) {
    const main = group[0]!;
    const before = { ...running };
    applyTurnPrestige(running, group);
    const last = turns[turns.length - 1];
    if (!isPlayableTurnMetaType(main.metaType) || !playerIds.includes(main.playerId)) {
      // Older rows can miss their parent. They belong to the turn just played.
      if (last) last.after = { ...running };
      continue;
    }
    turns.push({ id: main.id, actorId: main.playerId, before, after: { ...running }, main, rows: group });
  }
  return turns;
}

/**
 * Older logs saved a bonus objective as a bare, unlinked row. Taken out of
 * turn, it is an award during the turn before it, not a turn of its own.
 */
function isBareObjective({ main }: Turn): boolean {
  return (
    !main.metaType && main.objectiveCount > 0 &&
    !main.prestige && !main.contracts && !main.failures &&
    !Object.values(main.assistRecipients).some(Boolean) &&
    !Object.values(main.assistPrestigeRecipients).some(Boolean)
  );
}

function describeTurn(turn: Turn, gain: number, cost: number): TurningPointKind {
  if (cost < 0) return "big_turn";
  if (gain < 0) return "lost_prestige";
  if (turn.main.failures > 0) return "failed_contract";
  const shared = Object.entries(turn.main.assistPrestigeRecipients)
    .reduce((sum, [id, value]) => sum + (id === turn.actorId ? 0 : value), 0);
  if (shared > gain) return "shared_prestige";
  return gain === 0 ? "no_prestige" : "slow_turn";
}

/**
 * Win chances through a saved game, the turns that moved them most, and the
 * shared prestige that helped a rival. Every forecast uses only the turns
 * before it; the winner is read for the settled last step alone.
 */
export function analyzeGame(input: CoachInput): CoachReport {
  const work = analyzeGameSteps(input);
  let result = work.next();
  while (!result.done) result = work.next();
  return result.value;
}

/** The same analysis in small pieces, so a phone can keep drawing between them. Yields 0 to 1. */
export function* analyzeGameSteps(input: CoachInput): Generator<number, CoachReport> {
  const players = [...(input.players ?? [])]
    .map((player, index) => ({ id: String(player.id), seat: player.startOrder ?? index, index }))
    .sort((a, b) => a.seat - b.seat || a.index - b.index);
  const playerIds = players.map((player) => player.id);
  const targetAssumed = !(Number(input.targetPrestige) > 0);
  const target = targetAssumed ? DEFAULT_COACH_TARGET : Math.round(Number(input.targetPrestige));

  if (playerIds.length < 2) return emptyReport("unsupported", target, targetAssumed);

  const rounds = normalizeReplayRounds(input.rounds ?? []);
  const turns = readTurns(rounds, playerIds);
  if (!turns.length) return emptyReport("no_turns", target, targetAssumed);

  // Early imports kept contracts by turn but prestige only as a final total.
  const mains = turns.map((turn) => turn.main);
  if (
    mains.every((round) => !round.prestige && !Object.values(round.assistPrestigeRecipients).some(Boolean)) &&
    mains.filter((round) => round.contracts > 0).length >= 3
  ) {
    return emptyReport("no_turn_prestige", target, targetAssumed);
  }

  const best = createWinChanceModel(WIN_CHANCE_FIT, target);
  const spread = WIN_CHANCE_SPREAD.map((params: WinChanceParams) => createWinChanceModel(params, target));
  const leftAfter = new Map((input.concessions ?? []).map((c) => [String(c.playerId), c.turnsPlayed]));
  const gains: Record<string, number[]> = Object.fromEntries(playerIds.map((id) => [id, []]));

  // A player who concedes stays in the race until the first seat they skip, so
  // leaving is never counted against the last turn they took.
  const gone = new Set(playerIds.filter((id) => leftAfter.get(id) === 0));
  const isLeaver = (id: string) =>
    !gone.has(id) && leftAfter.has(id) && gains[id]!.length >= leftAfter.get(id)!;

  const firstIndex = playerIds.indexOf(turns[0]!.actorId);
  const seatAfter = (id: string) => (playerIds.indexOf(id) + 1) % playerIds.length;
  // First pass: which rows are awards rather than turns.
  const awards = new Set<number>();
  {
    const taken: Record<string, number> = {};
    let expected = firstIndex;
    turns.forEach((turn, index) => {
      if (index > 0 && playerIds[expected] !== turn.actorId && isBareObjective(turn)) {
        awards.add(index);
        return;
      }
      taken[turn.actorId] = (taken[turn.actorId] ?? 0) + 1;
      expected = seatAfter(turn.actorId);
      for (let skipped = 1; skipped < playerIds.length; skipped += 1) {
        const id = playerIds[expected]!;
        if (!leftAfter.has(id) || (taken[id] ?? 0) < leftAfter.get(id)!) break;
        expected = (expected + 1) % playerIds.length;
      }
    });
  }
  const lastTurnIndex = turns.reduce((last, _, index) => (awards.has(index) ? last : index), 0);

  const race = (prestige: Record<string, number>): RacePlayer[] =>
    playerIds.map((id) => ({
      id,
      prestige: prestige[id] ?? 0,
      gains: gains[id]!,
      active: !gone.has(id),
    }));
  const byId = (values: readonly number[]) =>
    Object.fromEntries(playerIds.map((id, index) => [id, values[index] ?? 0]));

  const makeStep = function* (
    step: number, turn: Turn | null, prestige: Record<string, number>, nextIndex: number,
  ): Generator<number, CoachStep> {
    const field = race(prestige);
    const values = best.chances(field, nextIndex);
    const others: number[][] = [];
    for (const model of spread) {
      yield step / (turns.length + 1);
      others.push(model.chances(field, nextIndex));
    }
    return {
      step,
      turnId: turn?.id ?? null,
      actorId: turn?.actorId ?? null,
      prestige: Object.fromEntries(playerIds.map((id) => [id, prestige[id] ?? 0])),
      chances: byId(values),
      // The resampled fits understate the doubt, so the range is never narrower
      // than the measured gap, easing off toward 0 and 100.
      low: byId(values.map((v, i) =>
        Math.max(0, Math.min(v - doubt(v), ...others.map((o) => o[i]!))))),
      high: byId(values.map((v, i) =>
        Math.min(1, Math.max(v + doubt(v), ...others.map((o) => o[i]!))))),
      final: false,
    };
  };

  const start = Object.fromEntries(playerIds.map((id) => [id, 0]));
  const steps: CoachStep[] = [yield* makeStep(0, null, start, firstIndex)];

  const winnerId = input.winnerId && playerIds.includes(String(input.winnerId))
    ? String(input.winnerId)
    : null;
  const allPoints: TurningPoint[] = [];
  const rivalAssists: RivalAssist[] = [];
  const playedPastTargetSteps: number[] = [];

  // Only the last turn can end the game, whether by a recorded winner or the target.
  const settle = (prestige: Record<string, number>, actorId: string) =>
    resolveTargetOutcome({
      targetPrestige: target,
      totals: Object.fromEntries(playerIds.map((id) => [id, { totalPrestige: prestige[id] ?? 0 }])),
      activePlayerIds: playerIds.filter((id) => !gone.has(id)),
      turnPlayerId: actorId,
    })?.winnerId ?? null;
  const certain = (id: string) => byId(playerIds.map((other) => (other === id ? 1 : 0)));
  const endedEarly = input.endReason === "called" || input.endReason === "last_standing";
  let nextIndex = firstIndex;
  let lastActorId: string | null = null;
  let settledId: string | null = null;

  for (const [index, turn] of turns.entries()) {
    const { actorId } = turn;
    const isLast = index === lastTurnIndex;
    const gain = (turn.after[actorId] ?? 0) - (turn.before[actorId] ?? 0);
    const isAward = awards.has(index);
    // Awards logged right after a turn belong to it when the turn is judged.
    let scored = turn.after;
    let bonus = 0;
    const awardRows: Round[][] = [];
    for (let next = index + 1; !isAward && awards.has(next); next += 1) {
      const award = turns[next]!;
      scored = award.after;
      awardRows.push(award.rows);
      if (award.actorId === actorId) bonus += (award.after[actorId] ?? 0) - (award.before[actorId] ?? 0);
    }

    const leavers: string[] = [];
    if (isAward) {
      const own = gains[actorId]!;
      if (actorId === lastActorId) own[own.length - 1] = own[own.length - 1]! + gain;
    } else {
      gains[actorId]!.push(gain);
      lastActorId = actorId;
      nextIndex = seatAfter(actorId);
      while (leavers.length < playerIds.length - 1) {
        const id = playerIds[nextIndex]!;
        if (id === actorId) break;
        if (isLeaver(id)) leavers.push(id);
        else if (!gone.has(id)) break;
        nextIndex = (nextIndex + 1) % playerIds.length;
      }
    }

    const previous = steps[steps.length - 1]!;
    // What the turn itself did: with its awards, and before anyone's leaving
    // changes the field.
    let played: number | null = null;
    if (!isAward && (leavers.length || scored !== turn.after)) {
      const own = gains[actorId]!;
      own[own.length - 1] = gain + bonus;
      played = byId(best.chances(race(scored), seatAfter(actorId)))[actorId]!;
      own[own.length - 1] = gain;
    }
    leavers.forEach((id) => gone.add(id));

    const step = yield* makeStep(index + 1, turn, turn.after, nextIndex);
    if (isLast) settledId = winnerId ?? settle(scored, actorId);
    // An award can be the winning point. Until it lands, the turn is a forecast.
    const wonByAward = isLast && scored !== turn.after && settle(turn.after, actorId) !== settledId;
    if (settledId && !wonByAward) {
      const settled = certain(settledId);
      Object.assign(step, { chances: settled, low: settled, high: settled, final: true });
    }

    // Reaching the target ends a game. If play went on, the score was probably
    // wrong at this point, so the turn is no evidence of good or bad play.
    const pastTarget = index < lastTurnIndex && playerIds.some((id) => (turn.after[id] ?? 0) >= target);
    if (pastTarget) playedPastTargetSteps.push(step.step);
    const enteredPast = pastTarget && (turn.after[actorId] ?? 0) >= target;
    if (!enteredPast && !isAward && !(isLast && settledId && endedEarly)) {
      const before = previous.chances[actorId]!;
      const after = isLast && settledId
        ? certain(settledId)[actorId]!
        : played ?? step.chances[actorId]!;
      const cost = 100 * (before - after);
      allPoints.push({
        step: step.step, turnId: turn.id, actorId, cost, before, after,
        kind: describeTurn(turn, gain + bonus, cost),
      });
    }

    for (const [toId, prestige] of Object.entries(turn.main.assistPrestigeRecipients)) {
      if (toId === actorId || !(prestige > 0) || !playerIds.includes(toId)) continue;
      // Replay the same turn with that share left out.
      const without = { ...turn.before };
      applyTurnPrestige(without, turn.rows.map((row) => row === turn.main
        ? { ...row, assistPrestigeRecipients: { ...row.assistPrestigeRecipients, [toId]: 0 } }
        : row));
      awardRows.forEach((rows) => applyTurnPrestige(without, rows));
      const chanceFor = (state: Record<string, number>) => {
        const endedBy = isLast ? settle(state, actorId) : null;
        return endedBy
          ? certain(endedBy)[toId]!
          : byId(best.chances(race(state), nextIndex))[toId]!;
      };
      rivalAssists.push({
        step: step.step, turnId: turn.id, fromId: actorId, toId, prestige,
        gift: 100 * (chanceFor(scored) - chanceFor(without)),
        toWinner: toId === winnerId,
      });
    }
    steps.push(step);
  }

  return {
    status: "ready",
    target,
    targetAssumed,
    playedPastTargetSteps,
    steps,
    turningPoints: Object.fromEntries(playerIds.map((id) => [
      id,
      allPoints
        .filter((point) => point.actorId === id && point.cost >= MIN_TURNING_POINT_COST)
        .sort((a, b) => b.cost - a.cost)
        .slice(0, MAX_TURNING_POINTS),
    ])),
    gameTurningPoints: allPoints
      .filter((point) => point.cost >= MIN_TURNING_POINT_COST && point.actorId !== winnerId)
      .sort((a, b) => b.cost - a.cost)
      .filter((point, index) => index === 0 || point.cost >= DECIDING_COST)
      .slice(0, MAX_TURNING_POINTS),
    // The turn that ended the game always gains, so it says nothing new.
    gameBigTurns: allPoints
      .filter((point) => point.cost <= -MIN_TURNING_POINT_COST && !(settledId && point.step === lastTurnIndex + 1))
      .filter((point) => !winnerId || point.actorId === winnerId)
      .sort((a, b) => a.cost - b.cost)
      .filter((point, index) => index === 0 || -point.cost >= DECIDING_GAIN)
      .slice(0, MAX_TURNING_POINTS),
    rivalAssists: rivalAssists.sort((a, b) => b.gift - a.gift),
  };
}
