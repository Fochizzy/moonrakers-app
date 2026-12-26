import {
  buildSubmitRoundCandidate,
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
    assistRecipients[id] = 1;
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
    failures: turn.action === "fail" ? 1 : 0,
    stayAtBase: turn.action === "base",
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
    rounds = buildSubmitRoundCandidate({
      activeTurnPlayerId: idOf(turn.seat),
      current: buildTurnInputs(turn, idOf),
      existingRounds: rounds,
      now: () => Date.parse(turn.at),
      createRoundId: (playerId) => `online-${turn.n}-${playerId}`,
    }).nextRounds;
  }

  const { winnerId, cloudGame } = prepareFinishGameState({
    activeGame: {
      // The table's game id doubles as the app's, so one game is never saved twice.
      id: result.gameId,
      createdAt: Date.parse(result.finishedAt),
      targetPrestige: result.target,
      concessions: [],
      endReason: "played_out",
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
