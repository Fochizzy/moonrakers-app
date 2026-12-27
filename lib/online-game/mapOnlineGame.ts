import {
  buildSubmitRoundCandidate,
  createPrestigeLossRounds,
  prepareFinishGameState,
  type SessionRound,
  type SessionTurnState,
} from "@/lib/game-session/gameSessionController";
import {
  isAiCrewGame,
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

  let rounds: SessionRound[] = [];
  for (const turn of result.turns) {
    if (turn.interrupted && !Object.keys(turn.losses).length && !Object.keys(turn.objectives).length) continue;
    const current = buildTurnInputs(turn, idOf);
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
    // An interrupted flight can retain a card's prestige cost without recording a failed mission.
    if (turn.interrupted) rounds.push(...createPrestigeLossRounds({
      linkedTurnId: mainRound.id,
      activeTurnPlayerId: idOf(turn.seat),
      missionPlayerIds: Object.fromEntries(turn.helpers.map((helper) => [idOf(helper.seat), 1])),
      prestigeLossByPlayer: current.prestigeLossByPlayer,
      now,
      createRoundId,
    }));
  }

  const concessions = (result.concessions ?? []).filter((entry) => entry.mode === "out").map((entry, index) => ({
    playerId: idOf(entry.seat),
    order: index + 1,
    turnsPlayed: entry.turnsPlayed,
    prestigeAtConcession: entry.prestige,
    reason: "conceded" as const,
    createdAt: Date.parse(entry.at),
  }));
  // A game over a set number of rounds has no prestige target (its number is the round count), and a race
  // can end below the target when the contracts run out. The server refuses a target the winner missed.
  const endReason = result.endReason ?? "played_out";
  const missedTarget = (result.players[result.winner]?.finalPrestige ?? 0) < result.target;
  const targetPrestige =
    result.rounds !== null || (endReason === "played_out" && missedTarget) ? null : result.target;
  const { winnerId, cloudGame } = prepareFinishGameState({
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
    (player) => cloudGame.totals[idOf(player.seat)]?.totalPrestige !== player.finalPrestige,
  );
  if (differs) throw new OnlineGameError("totals-differ");

  return { winnerId, game: { ...cloudGame, id: result.gameId } };
}
