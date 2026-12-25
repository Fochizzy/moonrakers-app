import { applyTurnPrestige, groupRoundsByTurn, type Round } from "@/engine/gameEngine";
import { createWinChanceModel, type RacePlayer, type WinChanceParams } from "@/engine/winChance";
import { WIN_CHANCE_FIT, WIN_CHANCE_SPREAD } from "@/engine/winChanceParams";
import { isPlayableTurnMetaType } from "@/utils/headToHeadMission";
import { normalizeReplayRounds } from "@/utils/roundReplay";

export const DEFAULT_COACH_TARGET = 15;
export const MAX_TURNING_POINTS = 3;
/** Swings smaller than this many points are not worth calling a turning point. */
export const MIN_TURNING_POINT_COST = 1;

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
  /** The turns, by anyone, that cost the player who took them the most. */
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
};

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
    turns.push({ id: main.id, actorId: main.playerId, before, after: { ...running }, main });
  }
  return turns;
}

function describeTurn(turn: Turn, cost: number): TurningPointKind {
  const gain = (turn.after[turn.actorId] ?? 0) - (turn.before[turn.actorId] ?? 0);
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

  const race = (prestige: Record<string, number>): RacePlayer[] =>
    playerIds.map((id) => ({
      id,
      prestige: prestige[id] ?? 0,
      gains: gains[id]!,
      active: !(leftAfter.has(id) && gains[id]!.length >= leftAfter.get(id)!),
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
      low: byId(values.map((v, i) => Math.min(v, ...others.map((o) => o[i]!)))),
      high: byId(values.map((v, i) => Math.max(v, ...others.map((o) => o[i]!)))),
      final: false,
    };
  };

  const start = Object.fromEntries(playerIds.map((id) => [id, 0]));
  const firstIndex = playerIds.indexOf(turns[0]!.actorId);
  const steps: CoachStep[] = [yield* makeStep(0, null, start, firstIndex)];

  const winnerId = input.winnerId && playerIds.includes(String(input.winnerId))
    ? String(input.winnerId)
    : null;
  const allPoints: TurningPoint[] = [];
  const rivalAssists: RivalAssist[] = [];
  const playedPastTargetSteps: number[] = [];

  for (const [index, turn] of turns.entries()) {
    const seat = playerIds.indexOf(turn.actorId);
    const nextIndex = (seat + 1) % playerIds.length;
    gains[turn.actorId]!.push((turn.after[turn.actorId] ?? 0) - (turn.before[turn.actorId] ?? 0));

    const step = yield* makeStep(index + 1, turn, turn.after, nextIndex);
    if (index === turns.length - 1 && winnerId) {
      const settled = byId(playerIds.map((id) => (id === winnerId ? 1 : 0)));
      Object.assign(step, { chances: settled, low: settled, high: settled, final: true });
    }

    const previous = steps[steps.length - 1]!;
    const cost = 100 * (previous.chances[turn.actorId]! - step.chances[turn.actorId]!);
    // Reaching the target ends a game. If play went on, the score was probably
    // wrong at this point, so the turn is no evidence of good or bad play.
    const pastTarget = !step.final && playerIds.some((id) => (turn.after[id] ?? 0) >= target);
    if (pastTarget) playedPastTargetSteps.push(step.step);
    const enteredPast = pastTarget && (turn.after[turn.actorId] ?? 0) >= target;
    if (!enteredPast) {
      allPoints.push({
        step: step.step, turnId: turn.id, actorId: turn.actorId,
        cost, kind: describeTurn(turn, cost),
      });
    }

    for (const [toId, prestige] of Object.entries(turn.main.assistPrestigeRecipients)) {
      if (toId === turn.actorId || !(prestige > 0) || !playerIds.includes(toId)) continue;
      const without = { ...turn.after, [toId]: Math.max(0, (turn.after[toId] ?? 0) - prestige) };
      const given = byId(best.chances(race(turn.after), nextIndex));
      const kept = byId(best.chances(race(without), nextIndex));
      rivalAssists.push({
        step: step.step, turnId: turn.id, fromId: turn.actorId, toId, prestige,
        gift: 100 * (given[toId]! - kept[toId]!),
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
      .filter((point) => point.cost >= MIN_TURNING_POINT_COST)
      .sort((a, b) => b.cost - a.cost)
      .slice(0, MAX_TURNING_POINTS),
    // The turn that ended the game always gains, so it says nothing new.
    gameBigTurns: allPoints
      .filter((point) => point.cost <= -MIN_TURNING_POINT_COST && !steps[point.step]!.final)
      .filter((point) => !winnerId || point.actorId === winnerId)
      .sort((a, b) => a.cost - b.cost)
      .slice(0, MAX_TURNING_POINTS),
    rivalAssists: rivalAssists.sort((a, b) => b.gift - a.gift),
  };
}
