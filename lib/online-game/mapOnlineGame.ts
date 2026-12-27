import { resolveCalledGameStandings } from "@/engine/concessions.ts";
import {
  HEAD_TO_HEAD_CURRENT_TURN_FIRST_PLACE_SCORE_BONUS,
  HEAD_TO_HEAD_OTHER_PLAYER_FIRST_PLACE_SCORE_BONUS,
  HEAD_TO_HEAD_SECOND_PLACE_SCORE_BONUS,
} from "@/utils/headToHeadMission";
import {
  buildSubmitRoundCandidate,
  createPrestigeLossRounds,
  prepareFinishGameState,
  type SessionRound,
  type SessionTurnState,
} from "@/lib/game-session/gameSessionController";
import {
  isAiCrewGame,
  runOnlineGamePrestige,
  OnlineGameError,
  type OnlineGameResult,
  type OnlineGameTurn,
} from "@/lib/online-game/onlineGameResult";

export type OnlineGameProfile = {
  id: string;
  name: string;
  displayName?: string;
  assignedCardArtIndex?: number | null;
};

// Before placement snapshots the public mission record included the actual
// prizes. Never infer a placement from balances after shopping or hazards.
function contestPlaces(turn: OnlineGameTurn, result: OnlineGameResult) {
  if (turn.contest) return turn.contest;
  if (turn.interrupted || turn.action === "base") return;
  const mission = result.log?.missions.find(m => m.turn === turn.n && m.leader === turn.seat &&
    m.contest && m.outcome !== "called-off");
  if (!mission) return;
  const winner = mission.crew.find(p => p.prestige === 1 && p.credits === 5);
  const runnerUp = mission.crew.find(p => p.prestige === 0 && p.credits === 3);
  const paid = (seat: number) => seat === turn.seat ? turn.prestige : turn.helpers.find(h => h.seat === seat)?.prestige;
  const first = winner && paid(winner.seat) ? winner.seat : null;
  const second = first !== null && runnerUp && paid(runnerUp.seat) !== undefined ? runnerUp.seat : null;
  return { first, second };
}

/** What the end of a turn records in a hand-logged game: one net number each. */
function buildTurnInputs(turn: OnlineGameTurn, idOf: (seat: number) => string): SessionTurnState {
  const lossOf = (seat: number) => turn.losses[seat] ?? 0;
  const assistRecipients: Record<string, number> = {};
  const assistPrestigeRecipients: Record<string, number> = {};
  const prestigeLossByPlayer: Record<string, number> = {};

  for (const helper of turn.helpers) {
    const id = idOf(helper.seat);
    const net = helper.prestige - lossOf(helper.seat);
    if (!turn.interrupted) assistRecipients[id] = 1;
    if (net > 0) assistPrestigeRecipients[id] = net;
    if (net < 0) prestigeLossByPlayer[id] = -net;
  }

  const objectiveAwardsByPlayer: Record<string, number> = {};
  for (const [seat, amount] of Object.entries(turn.objectives)) {
    if (Number(seat) !== turn.seat) objectiveAwardsByPlayer[idOf(Number(seat))] = amount;
  }

  return {
    prestige: turn.prestige - lossOf(turn.seat),
    contracts: turn.action === "success" ? 1 : 0,
    failures: turn.action === "fail" && !turn.interrupted ? 1 : 0,
    stayAtBase: turn.action === "base" && !turn.interrupted,
    assistRecipients,
    assistPrestigeRecipients,
    prestigeLossByPlayer,
    objectiveCount: turn.objectives[turn.seat] ?? 0,
    objectiveAwardsByPlayer,
  };
}

/**
 * The finished game as the app would hold it had the turns been logged by hand.
 * `profileBySeat` names the app player in each seat, in table order.
 */
export function mapOnlineGame(result: OnlineGameResult, profileBySeat: OnlineGameProfile[]) {
  if (isAiCrewGame(result)) {
    throw new Error("Games with AI crew are kept apart from ranked games.");
  }
  const seatCount = result.players.length;
  const ids = new Set(profileBySeat.map((profile) => profile.id));
  if (profileBySeat.length !== seatCount || ids.size !== seatCount) {
    throw new Error("Every seat needs its own player.");
  }
  const profileOf = (seat: number) => profileBySeat[seat] as OnlineGameProfile;
  const idOf = (seat: number) => profileOf(seat).id;

  // The app lists players in turn order, starting with whoever went first.
  const inTurnOrder = [
    ...result.players.slice(result.firstSeat),
    ...result.players.slice(0, result.firstSeat),
  ];
  const players = inTurnOrder.map((player, order) => {
    const profile = profileOf(player.seat);
    return {
      id: profile.id,
      name: profile.name,
      displayName: profile.displayName,
      color: player.color as string,
      assignedCardArtIndex: profile.assignedCardArtIndex ?? null,
      startOrder: order,
    };
  });

  const replacements = (result.concessions ?? []).filter((entry) => entry.mode === "ai");
  const ledger = replacements.length ? runOnlineGamePrestige(result) : [];
  let rounds: SessionRound[] = [];
  for (const turn of result.turns) {
    if (turn.interrupted && !Object.keys(turn.losses).length && !Object.keys(turn.objectives).length) continue;
    const retired = replacements.filter((change) => change.turn <= turn.n);
    const ledByReplacement = retired.some((change) => change.seat === turn.seat);
    const current = buildTurnInputs(turn, idOf);
    // A handoff can happen mid-mission. The snapshot at that instant is
    // authoritative, even when the same seat earns or loses more this turn.
    for (const change of retired) {
      const id = idOf(change.seat);
      const delta = change.turn === turn.n
        ? change.prestige - (ledger[turn.n - 2]?.[change.seat] ?? 0) : 0;
      if (change.seat === turn.seat) {
        current.prestige = delta;
        current.contracts = current.failures = current.objectiveCount = 0;
      } else {
        delete current.assistRecipients[id];
        delete current.assistPrestigeRecipients[id];
        delete current.prestigeLossByPlayer?.[id];
        delete current.objectiveAwardsByPlayer?.[id];
        if (delta > 0) {
          const objectives = Math.min(delta, turn.objectives[change.seat] ?? 0);
          if (objectives) current.objectiveAwardsByPlayer![id] = objectives;
          if (delta > objectives) current.assistPrestigeRecipients[id] = delta - objectives;
        }
        if (delta < 0) current.prestigeLossByPlayer![id] = -delta;
      }
    }
    const contest = contestPlaces(turn, result);
    if (contest) {
      // The Table keeps contestants in the old helpers ledger for replay.
      // Hand entry awards the winner's one prestige in a linked placement.
      const human = (seat: number | null) => seat !== null && !retired.some(change => change.seat === seat)
        ? idOf(seat) : null;
      const first = current.headToHeadFirstPlaceId = human(contest.first);
      current.headToHeadSecondPlaceId = human(contest.second);
      current.contracts = current.failures = 0;
      current.assistRecipients = {};
      if (first === idOf(turn.seat)) current.prestige--;
      else if (first) {
        if (current.assistPrestigeRecipients[first]) current.assistPrestigeRecipients[first]--;
        else current.prestigeLossByPlayer![first] = (current.prestigeLossByPlayer![first] ?? 0) + 1;
      }
      // Non-prize card gains use the Table's other bonus prestige category.
      for (const [id, amount] of Object.entries(current.assistPrestigeRecipients)) {
        if (amount) current.objectiveAwardsByPlayer![id] = (current.objectiveAwardsByPlayer![id] ?? 0) + amount;
      }
      current.assistPrestigeRecipients = {};
    }
    // Omit AI-only turns. Keep a neutral row when other players still
    // earned rewards or took losses, with no assist points for the AI.
    if (ledByReplacement && !current.headToHeadFirstPlaceId && !current.headToHeadSecondPlaceId &&
        !current.prestige && !Object.keys(current.assistPrestigeRecipients).length &&
        !Object.keys(current.prestigeLossByPlayer ?? {}).length &&
        !Object.keys(current.objectiveAwardsByPlayer ?? {}).length) continue;
    const now = () => Date.parse(turn.at);
    const createRoundId = (playerId: string) => `online-${turn.n}-${playerId}`;
    const { mainRound, nextRounds } = buildSubmitRoundCandidate({
      activeTurnPlayerId: idOf(turn.seat),
      current,
      existingRounds: rounds,
      now,
      createRoundId,
    });
    rounds = nextRounds;
    // The manual form requires both places. The Table can have one eligible
    // scorer or one human prize alongside a permanent AI replacement.
    const first = current.headToHeadFirstPlaceId, second = current.headToHeadSecondPlaceId;
    if (Boolean(first) !== Boolean(second)) {
      const playerId = (first || second)!;
      rounds.push({
        ...mainRound,
        id: createRoundId(playerId + (first ? "-head-to-head-first" : "-head-to-head-second")),
        playerId, prestige: first ? 1 : 0, objectiveCount: 0, objectivePrestige: 0,
        metaType: first ? "headToHeadFirstPlace" : "headToHeadSecondPlace",
        linkedTurnId: mainRound.id,
        headToHeadScoreBonus: !first ? HEAD_TO_HEAD_SECOND_PLACE_SCORE_BONUS :
          first === mainRound.playerId ? HEAD_TO_HEAD_CURRENT_TURN_FIRST_PLACE_SCORE_BONUS :
            HEAD_TO_HEAD_OTHER_PLAYER_FIRST_PLACE_SCORE_BONUS,
      });
    }
    if (retired.length) {
      if (ledByReplacement) mainRound.assistRecipients = {};
      mainRound.assistPrestigeRecipients = { ...current.assistPrestigeRecipients };
    }
    // Preserve real losses on an interrupted flight or a replacement's
    // mission even when no human leader has a contract or failure.
    if (turn.interrupted || retired.length || contest) {
      const missing = Object.fromEntries(Object.entries(current.prestigeLossByPlayer ?? {}).filter(
        ([id]) => !rounds.some((r) => r.linkedTurnId === mainRound.id && r.playerId === id && r.metaType === "prestigeLoss"),
      ));
      rounds.push(...createPrestigeLossRounds({
        linkedTurnId: mainRound.id,
        activeTurnPlayerId: idOf(turn.seat),
        missionPlayerIds: Object.fromEntries(Object.keys(missing).map((id) => [id, 1])),
        prestigeLossByPlayer: missing,
        now,
        createRoundId,
      }));
    }
  }

  const concessions = (result.concessions ?? []).map((entry, index) => ({
    playerId: idOf(entry.seat),
    order: index + 1,
    turnsPlayed: entry.turnsPlayed,
    prestigeAtConcession: entry.prestige,
    reason: "conceded" as const,
    createdAt: Date.parse(entry.at),
  }));
  // A game over a set number of rounds has no prestige target (its number is the round count), and a race
  // can end below the target when the contracts run out. The server refuses a target the winner missed.
  const active = players.filter((player) => !concessions.some((c) => c.playerId === player.id));
  if (!active.length) throw new OnlineGameError("wrong-shape");
  const endReason = replacements.length && active.length === 1 ? "last_standing" : result.endReason ?? "played_out";
  const missedTarget = (result.players[result.winner]?.finalPrestige ?? 0) < result.target;
  const targetPrestige =
    result.rounds !== null || (endReason === "played_out" && missedTarget) ? null : result.target;
  const { cloudGame } = prepareFinishGameState({
    activeGame: {
      // The table's game id doubles as the app's, so one game is never saved twice.
      id: result.gameId,
      createdAt: Date.parse(result.finishedAt),
      targetPrestige,
      concessions,
      endReason,
    },
    players,
    rounds,
    winnerId: idOf(result.winner),
  });
  const differs = result.players.some(
    (player) => cloudGame.totals[idOf(player.seat)]?.totalPrestige !==
      (replacements.find((change) => change.seat === player.seat)?.prestige ?? player.finalPrestige),
  );
  if (differs) throw new OnlineGameError("totals-differ");

  // Retain a human winner, including a Table tiebreak. If a replacement
  // won, rank only the humans still playing by the app's usual standings.
  const winnerId = active.find((player) => player.id === idOf(result.winner))?.id ??
    resolveCalledGameStandings({ totals: cloudGame.totals, activePlayerIds: active.map((p) => p.id) }).ranking[0]!;
  const rankedTarget = endReason === "played_out" && cloudGame.totals[winnerId]!.totalPrestige < result.target
    ? null : targetPrestige;
  return { winnerId, game: { ...cloudGame, id: result.gameId, targetPrestige: rankedTarget } };
}

/** Match the summary to the ranked winner before any unlinked profiles are chosen. */
export function rankedWinnerSeat(result: OnlineGameResult): number {
  if (isAiCrewGame(result) || !result.concessions?.some((c) => c.seat === result.winner)) return result.winner;
  const profiles = result.players.map(({ seat, name }) => ({ id: String(seat), name }));
  return Number(mapOnlineGame(result, profiles).winnerId);
}
