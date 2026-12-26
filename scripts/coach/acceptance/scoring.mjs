/* eslint-disable */
// ../../../../../../home/user/moonrakers-app/utils/headToHeadMission.ts
function isPlayableTurnMetaType(metaType) {
  return !metaType || metaType === "main";
}

// ../../../../../../home/user/moonrakers-app/engine/gameEngine.ts
function n(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
function nonNegativeNumber(value) {
  return Math.max(0, n(value));
}
function objectiveCount(value) {
  return Math.max(0, Math.floor(n(value)));
}
function nonNegativeInt(value) {
  return Math.max(0, Math.floor(n(value)));
}
function safeDivide(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : 0;
}
function emptyTotals() {
  return {
    totalPrestige: 0,
    directPrestige: 0,
    objectiveCount: 0,
    objectivePrestige: 0,
    assistPrestigeReceived: 0,
    assistPrestigeSent: 0,
    prestigeLost: 0,
    prestigeFloorAdjustment: 0,
    assistPrestigeBySource: {},
    assistCountBySource: {},
    score: 0,
    assists: 0,
    failures: 0,
    contracts: 0,
    headToHeadScoreBonus: 0,
    allContractsEfficiency: 0,
    assistEfficiency: 0,
    directEfficiency: 0
  };
}
function createRound(playerId, current) {
  const count = objectiveCount(current.objectiveCount);
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    playerId,
    prestige: n(current.prestige),
    contracts: Math.max(0, Math.min(1, n(current.contracts))),
    failures: Math.max(0, Math.min(1, n(current.failures))),
    assistRecipients: Object.fromEntries(
      Object.entries(current.assistRecipients ?? {}).filter(
        ([, value]) => n(value) > 0
      )
    ),
    assistPrestigeRecipients: Object.fromEntries(
      Object.entries(current.assistPrestigeRecipients ?? {}).filter(
        ([recipientId]) => n((current.assistRecipients ?? {})[recipientId]) > 0
      ).map(([recipientId, value]) => [recipientId, nonNegativeNumber(value)])
    ),
    objectiveCount: count,
    objectivePrestige: count,
    createdAt: Date.now()
  };
}
function getNextTurnIndex(currentIndex, playerCount) {
  if (playerCount <= 0) return 0;
  return (currentIndex + 1) % playerCount;
}
function getTotalPrestigeFromTotals(totals) {
  return Math.max(
    0,
    n(totals?.directPrestige) + n(totals?.objectivePrestige) + n(totals?.assistPrestigeReceived) - n(totals?.prestigeLost) + n(totals?.prestigeFloorAdjustment)
  );
}
function getScoreForAssist(assists) {
  return Math.max(0, n(assists)) * 3;
}
function getScoreForContracts(contracts) {
  return Math.max(0, n(contracts)) * 5;
}
function getScoreForFailures(failures) {
  return Math.max(0, n(failures)) * 4;
}
function getDirectEfficiency(directPrestige, contracts) {
  return safeDivide(n(directPrestige), n(contracts));
}
function getAssistEfficiency(assistPrestigeReceived, assists) {
  return safeDivide(n(assistPrestigeReceived), n(assists));
}
function getAllContractsEfficiency(directPrestige, assistPrestigeReceived, contracts, assists) {
  return safeDivide(
    n(directPrestige) + n(assistPrestigeReceived),
    n(contracts) + n(assists)
  );
}
function buildTotals(rounds, players) {
  const totals = {};
  for (const player of players) {
    totals[player.id] = emptyTotals();
  }
  for (const round of rounds) {
    let actorTotals = totals[round.playerId];
    if (!actorTotals) {
      actorTotals = emptyTotals();
      totals[round.playerId] = actorTotals;
    }
    const roundObjectiveCount = objectiveCount(
      round.objectiveCount ?? round.objectivePrestige
    );
    if (round.metaType === "prestigeLoss") {
      actorTotals.prestigeLost += Math.max(0, -n(round.prestige));
    } else {
      actorTotals.directPrestige += n(round.prestige);
    }
    actorTotals.objectiveCount += roundObjectiveCount;
    actorTotals.objectivePrestige += roundObjectiveCount;
    actorTotals.contracts += Math.max(0, Math.min(1, n(round.contracts)));
    actorTotals.failures += Math.max(0, Math.min(1, n(round.failures)));
    actorTotals.headToHeadScoreBonus += n(round.headToHeadScoreBonus);
    if (isPlayableTurnMetaType(round.metaType)) {
      for (const rawAssist of Object.values(round.assistRecipients ?? {})) {
        if (n(rawAssist) > 0) {
          actorTotals.assists += 1;
        }
      }
      for (const [recipientId, rawAssistPrestige] of Object.entries(
        round.assistPrestigeRecipients ?? {}
      )) {
        if (!totals[recipientId]) {
          totals[recipientId] = emptyTotals();
        }
        const recipientTotals = totals[recipientId];
        const assistPrestige = nonNegativeNumber(rawAssistPrestige);
        const assistCountForRecipient = n((round.assistRecipients ?? {})[recipientId]) > 0 ? 1 : 0;
        if (assistPrestige === 0 && assistCountForRecipient === 0) continue;
        recipientTotals.assistPrestigeReceived += assistPrestige;
        recipientTotals.assistPrestigeBySource[round.playerId] = n(recipientTotals.assistPrestigeBySource[round.playerId]) + assistPrestige;
        recipientTotals.assistCountBySource[round.playerId] = n(recipientTotals.assistCountBySource[round.playerId]) + assistCountForRecipient;
        actorTotals.assistPrestigeSent += assistPrestige;
      }
    }
  }
  for (const [playerId, adjustment] of Object.entries(
    getPrestigeFloorAdjustments(rounds)
  )) {
    if (!totals[playerId]) totals[playerId] = emptyTotals();
    totals[playerId].prestigeFloorAdjustment = adjustment;
  }
  for (const playerId of Object.keys(totals)) {
    const totalsForPlayer = totals[playerId];
    if (!totalsForPlayer) continue;
    totalsForPlayer.totalPrestige = getTotalPrestigeFromTotals(totalsForPlayer);
    totalsForPlayer.score = totalsForPlayer.totalPrestige + getScoreForContracts(totalsForPlayer.contracts) + getScoreForAssist(totalsForPlayer.assists) - getScoreForFailures(totalsForPlayer.failures) + n(totalsForPlayer.headToHeadScoreBonus);
    totalsForPlayer.allContractsEfficiency = getAllContractsEfficiency(
      totalsForPlayer.directPrestige,
      totalsForPlayer.assistPrestigeReceived,
      totalsForPlayer.contracts,
      totalsForPlayer.assists
    );
    totalsForPlayer.assistEfficiency = getAssistEfficiency(
      totalsForPlayer.assistPrestigeReceived,
      totalsForPlayer.assists
    );
    totalsForPlayer.directEfficiency = getDirectEfficiency(
      totalsForPlayer.directPrestige,
      totalsForPlayer.contracts
    );
  }
  return totals;
}
function getLeaderboard(totals, players, _rounds = []) {
  return players.map((player) => {
    const playerTotals = totals[player.id] ?? emptyTotals();
    return {
      playerId: player.id,
      id: player.id,
      player,
      name: player.name,
      color: player.color,
      totalPrestige: getTotalPrestigeFromTotals(playerTotals),
      directPrestige: n(playerTotals.directPrestige),
      objectiveCount: nonNegativeInt(playerTotals.objectiveCount),
      objectivePrestige: n(playerTotals.objectivePrestige),
      assistPrestigeReceived: n(playerTotals.assistPrestigeReceived),
      assistPrestigeSent: n(playerTotals.assistPrestigeSent),
      score: n(playerTotals.score),
      assists: nonNegativeInt(playerTotals.assists),
      failures: nonNegativeInt(playerTotals.failures),
      contracts: nonNegativeInt(playerTotals.contracts),
      headToHeadScoreBonus: n(playerTotals.headToHeadScoreBonus),
      allContractsEfficiency: n(playerTotals.allContractsEfficiency),
      assistEfficiency: n(playerTotals.assistEfficiency),
      directEfficiency: n(playerTotals.directEfficiency)
    };
  }).sort((a, b) => {
    if (b.totalPrestige !== a.totalPrestige) {
      return b.totalPrestige - a.totalPrestige;
    }
    if (b.score !== a.score) return b.score - a.score;
    return a.name.localeCompare(b.name);
  });
}
function getLeadingPlayerIds(totals, players) {
  const ranking = getLeaderboard(totals, players);
  const leader = ranking[0];
  if (!leader) return [];
  const best = leader.totalPrestige;
  return ranking.filter((entry) => entry.totalPrestige === best).map((entry) => entry.id);
}
function groupRoundsByTurn(rounds) {
  const roundIds = new Set(rounds.map((round) => round.id).filter(Boolean));
  const linkedByTurn = /* @__PURE__ */ new Map();
  const turns = [];
  for (const round of rounds) {
    if (round.linkedTurnId && roundIds.has(round.linkedTurnId)) {
      const linked = linkedByTurn.get(round.linkedTurnId) ?? [];
      linked.push(round);
      linkedByTurn.set(round.linkedTurnId, linked);
    } else {
      turns.push(round);
    }
  }
  return turns.map((turn) => [turn, ...linkedByTurn.get(turn.id ?? "") ?? []]);
}
function applyTurnPrestige(running, turn) {
  for (const round of turn) {
    const prestige = round.metaType === "prestigeLoss" ? Math.min(0, n(round.prestige)) : n(round.prestige);
    running[round.playerId] = n(running[round.playerId]) + prestige;
    if (isPlayableTurnMetaType(round.metaType)) {
      for (const [playerId, assist] of Object.entries(round.assistPrestigeRecipients ?? {})) {
        running[playerId] = n(running[playerId]) + nonNegativeNumber(assist);
      }
    }
  }
  const adjustments = {};
  for (const [playerId, prestige] of Object.entries(running)) {
    if (prestige < 0) {
      adjustments[playerId] = -prestige;
      running[playerId] = 0;
    }
  }
  for (const round of turn) {
    running[round.playerId] = n(running[round.playerId]) + objectiveCount(round.objectiveCount ?? round.objectivePrestige);
  }
  return adjustments;
}
function getPrestigeFloorAdjustments(rounds) {
  const running = {};
  const adjustments = {};
  for (const turn of groupRoundsByTurn(rounds)) {
    for (const [playerId, adjustment] of Object.entries(applyTurnPrestige(running, turn))) {
      adjustments[playerId] = n(adjustments[playerId]) + adjustment;
    }
  }
  return adjustments;
}
export {
  applyTurnPrestige,
  buildTotals,
  createRound,
  getAllContractsEfficiency,
  getAssistEfficiency,
  getDirectEfficiency,
  getLeaderboard,
  getLeadingPlayerIds,
  getNextTurnIndex,
  getPrestigeFloorAdjustments,
  getScoreForAssist,
  getScoreForContracts,
  getScoreForFailures,
  getTotalPrestigeFromTotals,
  groupRoundsByTurn
};
