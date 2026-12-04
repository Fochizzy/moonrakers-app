import assert from "node:assert/strict";

import { normalizeGameDraftRow } from "../lib/cloud/game-drafts/normalizeGameDraftRow.ts";
import { carryForwardGameEndState } from "../lib/game-draft/carryForwardGameEndState.ts";
import { buildCompletedGamePayload } from "../lib/game-save/buildCompletedGamePayload.ts";

const HOST = "11111111-1111-4111-8111-111111111111";
const GUEST = "22222222-2222-4222-8222-222222222222";
const DRAFT = "33333333-3333-4333-8333-333333333333";

const baseGame = {
  id: DRAFT,
  players: [
    { id: HOST, name: "Nova", startOrder: 0 },
    { id: GUEST, name: "Pike", startOrder: 1 },
  ],
  rounds: [],
  totals: {
    [HOST]: { totalPrestige: 12, score: 15 },
    [GUEST]: { totalPrestige: 4, score: 6 },
  },
};

// --- the payload carries the target, the end reason and each concession -----
const payload = buildCompletedGamePayload({
  hostProfileId: HOST,
  winnerId: HOST,
  activeGame: {
    ...baseGame,
    targetPrestige: 12,
    endReason: "last_standing",
    concessions: [
      {
        playerId: GUEST,
        order: 1,
        turnsPlayed: 3,
        prestigeAtConcession: 4,
        reason: "left_table",
        createdAt: 5,
      },
    ],
  },
});

assert.equal(payload.target_prestige, 12);
assert.equal(payload.end_reason, "last_standing");
const [hostRow, guestRow] = payload.participants;
assert.deepEqual(
  [hostRow?.conceded_after_round, hostRow?.concession_order, hostRow?.concession_reason],
  [null, null, null],
  "the winner has no concession",
);
assert.deepEqual(
  [guestRow?.conceded_after_round, guestRow?.concession_order, guestRow?.concession_reason],
  [3, 1, "left_table"],
);

// --- an older client's game sends neither new game-level field --------------
const legacyPayload = buildCompletedGamePayload({
  hostProfileId: HOST,
  winnerId: HOST,
  activeGame: baseGame,
});
assert.equal("target_prestige" in legacyPayload, false);
assert.equal("end_reason" in legacyPayload, false);

// --- patches that predate targets keep them -----------------------------------
const previous = {
  turnIndex: 0,
  rounds: [],
  totals: {},
  current: {
    prestige: 0,
    contracts: 0,
    failures: 0,
    assistRecipients: {},
    assistPrestigeRecipients: {},
    objectiveCount: 0,
  },
  roundCount: 0,
  targetPrestige: 10,
  concessions: [
    { playerId: GUEST, order: 1, turnsPlayed: 1, prestigeAtConcession: 2, reason: "conceded" as const, createdAt: 1 },
  ],
  endReason: null,
};
const { targetPrestige: _t, concessions: _c, endReason: _e, ...legacyPatch } = previous;
const carried = carryForwardGameEndState({ ...legacyPatch, turnIndex: 1 }, previous);
assert.equal(carried.turnIndex, 1);
assert.equal(carried.targetPrestige, 10, "a patch without a target keeps the stored one");
assert.equal(carried.concessions?.length, 1, "a patch without concessions keeps them");
assert.equal(
  carryForwardGameEndState({ ...previous, endReason: "called" }, previous).endReason,
  "called",
  "an explicit end reason wins",
);
assert.equal(
  carryForwardGameEndState({ ...previous, targetPrestige: null }, previous).targetPrestige,
  null,
  "an explicit null is kept, not replaced",
);

// --- the synced draft round-trips the new fields ----------------------------
const restored = normalizeGameDraftRow({
  profile_id: HOST,
  draft_id: DRAFT,
  phase: "ready_to_finish",
  revision: 1,
  payload: {
    turnOrder: [HOST, GUEST],
    playerSnapshots: [
      { id: HOST, name: "Nova" },
      { id: GUEST, name: "Pike" },
    ],
    gameplay: {
      ...previous,
      targetPrestige: "15",
      endReason: "bogus",
      concessions: [{ playerId: GUEST, reason: "left_table", createdAt: 9 }, { playerId: "" }],
    },
  },
});
assert.equal(restored?.gameplay?.targetPrestige, 15);
assert.equal(restored?.gameplay?.endReason, null, "unknown end reasons are dropped");
assert.deepEqual(
  restored?.gameplay?.concessions?.map((c) => [c.playerId, c.order, c.reason]),
  [[GUEST, 1, "left_table"]],
);

const legacyDraft = normalizeGameDraftRow({
  profile_id: HOST,
  draft_id: DRAFT,
  phase: "in_progress",
  payload: { gameplay: legacyPatch },
});
assert.equal(legacyDraft?.gameplay?.targetPrestige, null, "a draft from before targets has none");
assert.deepEqual(legacyDraft?.gameplay?.concessions, []);

console.log("game concessions save payload OK");
