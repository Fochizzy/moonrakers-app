// AI crew games never count. This holds because nothing that ranks, rates or
// charts can reach them, not because something filters them out, so this pins
// the few files that may name them, their table's rules, and the entry points.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { projectRoot } = require("./support/ts-require.cjs");
const read = (file) => fs.readFileSync(path.join(projectRoot, file), "utf8").replace(/\r\n/g, "\n");
const MIGRATION = "supabase/migrations/20261226120000_moonrakers_ai_crew_games.sql";
const REGISTRATION = "supabase/migrations/20261227224000_moonrakers_register_table_game.sql";
const RANK_CONCESSIONS = "supabase/migrations/20261227231500_moonrakers_rank_table_concessions.sql";
const EXCLUDE_AUTOMATION = "supabase/migrations/20261230025836_moonrakers_exclude_automated_games.sql";

function listFiles(dir) {
  const full = path.join(projectRoot, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full, { withFileTypes: true }).flatMap((entry) => {
    const name = `${dir}/${entry.name}`;
    if (["node_modules", ".next", ".open-next", "dist"].includes(entry.name)) return [];
    if (entry.isDirectory()) return listFiles(name);
    return /\.(?:[cm]?[jt]sx?|sql)$/.test(entry.name) ? [name] : [];
  });
}

// --- who may name them ----------------------------------------------------------
const MENTION = /ai[_-]?crew[_-]?games|aiCrewRecord/i;
const websiteNavigation = [
  "apps/dashboard/src/components/layout/DashboardSidebar.tsx",
  "apps/dashboard/src/components/layout/DashboardSidebar.test.tsx",
  "apps/dashboard/src/components/preview/PreviewView.test.tsx",
  "apps/dashboard/src/components/preview/PreviewView.tsx",
  "apps/dashboard/src/lib/hubs.ts",
];
for (const file of websiteNavigation) {
  assert.doesNotMatch(read(file), /ai_crew_games|aiCrewRecord|from ["'][^"']*\/ai-crew-games\//i);
}
const mentions = ["app", "components", "engine", "lib", "store", "theme", "utils", "apps", "packages", "supabase"]
  .flatMap(listFiles)
  .filter((file) => MENTION.test(read(file)));
assert.deepEqual(mentions.sort(), [
  "app/ai-crew-games.tsx",
  ...websiteNavigation,
  "app/online-game.tsx",
  "components/online-game/AiCrewDecks.tsx",
  "components/online-game/AiCrewGamesLink.tsx",
  "lib/online-game/importOnlineGames.ts",
  "components/online-game/OnlineGameCard.tsx",
  "lib/ai-crew-games/aiCrewDecks.ts",
  "lib/ai-crew-games/aiCrewGames.ts",
  "lib/ai-crew-games/aiCrewGamesStore.ts",
  "lib/ai-crew-games/aiCrewRecord.ts",
  "lib/auth/useSharedCloudBootstrap.ts",
  "lib/web/webUpdates.ts",
  MIGRATION,
  REGISTRATION,
  RANK_CONCESSIONS,
  EXCLUDE_AUTOMATION,
  "supabase/tests/ai_crew_games.test.sql",
  "supabase/tests/automated_games.test.sql",
  "utils/appRoutes.ts",
  "utils/storage/storage.ts",
  "utils/storage/storageKeys.ts",
].sort(), "AI crew records stay separate from ranked data; dashboard navigation can link to the records");

// The exclusion only constrains IDs. It cannot read crew results into a report.
const exclusion = read(EXCLUDE_AUTOMATION);
assert.match(exclusion, /alter table public\.ai_crew_games add constraint crew_exclude_automation\s+check \(not private\.is_automated_table_game\(game_id\)\);/);
assert.equal(exclusion.match(/ai_crew_games/gi)?.length, 1);
assert.doesNotMatch(read("supabase/tests/automated_games.test.sql"), /(?:from|join)\s+public\.ai_crew_games/i);

// Trusted delivery writes a separate owner record and returns before any
// human game, ranked log or rating can be written.
for (const file of [REGISTRATION, RANK_CONCESSIONS]) {
  const registration = read(file);
  const aiStart = registration.lastIndexOf("if has_ai then");
  const rankedStart = registration.indexOf("insert into public.games(");
  assert.ok(aiStart > 0 && rankedStart > aiStart);
  const aiDelivery = registration.slice(aiStart, rankedStart);
  assert.match(aiDelivery, /insert into public\.ai_crew_games\(profile_id, game_id, seat, result\)/);
  assert.match(aiDelivery, /on conflict \(profile_id, game_id\) do nothing;/);
  assert.match(aiDelivery, /return jsonb_build_object\('gameId', table_id, 'alreadyLogged', added = 0\);\s+end if;/);
  assert.doesNotMatch(aiDelivery, /online_game_logs|refresh_all_elo_snapshots|admin_refresh_analytics/);
  assert.doesNotMatch(registration.slice(rankedStart), /ai_crew_games/);
}
const update = read(RANK_CONCESSIONS);
assert.match(update, /create or replace function private\.persist_table_game\(/);
assert.match(update, /revoke all on function private\.persist_table_game\([^)]+\)\s+from public, anon, authenticated, service_role;/);
assert.doesNotMatch(update, /^grant\b/im);
const registration = read(REGISTRATION);
assert.match(registration, /revoke all on function public\.register_table_game\([^)]+\)\s+from public, anon, authenticated;/);
assert.match(registration, /grant execute on function public\.register_table_game\([^)]+\)\s+to service_role;/);

// Only one file talks to the table, and that file talks to nothing else.
const api = read("lib/ai-crew-games/aiCrewGames.ts");
assert.equal(mentions.filter((file) => /\.tsx?$/.test(file) && read(file).includes("ai_crew_games")).join(), "lib/ai-crew-games/aiCrewGames.ts");
assert.deepEqual(api.match(/\.from\([^)]*\)/g), Array(6).fill(".from(TABLE)"));
assert.doesNotMatch(api, /\.rpc\(/);

// Sign-out only empties them.
assert.deepEqual(
  read("lib/auth/useSharedCloudBootstrap.ts").match(/\w*AiCrew\w*/g),
  ["clearAiCrewGames", "clearAiCrewGames"],
);

// They take nothing from, and give nothing to, the code that saves ranked games.
for (const file of ["aiCrewDecks.ts", "aiCrewGames.ts", "aiCrewGamesStore.ts", "aiCrewRecord.ts"]) {
  assert.doesNotMatch(
    read(`lib/ai-crew-games/${file}`),
    /game-save|game-session|game-draft|rollup|setGames\(\)|hydrateCloud|gameCoach|lib\/coach|mapOnlineGame|saveOnlineGame/,
    file,
  );
}
// The Game Coach reads the app's saved games and its own resolver, never these.
for (const file of [
  "app/game-coach.tsx", "app/summary.tsx", "components/analytics/GameCoach.tsx", "components/home/LastGameCoachLink.tsx",
  "utils/gameCoach.ts", "utils/gameCoachPresentation.ts", ...listFiles("lib/coach"), ...listFiles("components/analytics/coach"),
]) {
  assert.doesNotMatch(read(file), /ai-crew|AiCrew|online-game/i, `${file} must not know AI crew games`);
}

// --- the screen sends them the right way ---------------------------------------------
const screen = read("app/online-game.tsx");
assert.match(
  screen,
  /if \(isAiGame\) \{\s*await addAiCrewGame\(profileId, mySeat, result\);\s*router\.replace\(buildAiCrewGamesRoute\(result\.gameId\)\);\s*return;\s*\}/,
  "an AI crew game leaves before any ranked saving, and opens its page",
);
assert.match(screen, /Goes to AI crew games\. Doesn't count in rankings\./);
assert.match(read("lib/online-game/mapOnlineGame.ts"), /if \(isAiCrewGame\(result\)\) \{\s*throw/);

// --- entry points --------------------------------------------------------------------------
for (const file of ["app/index.tsx", "app/history.tsx"]) {
  const entry = file === "app/index.tsx" ? "<OnlineGameCard launch />" : "<OnlineGameCard />";
  assert.ok(read(file).includes(entry), `${file} always offers to log an online game`);
  assert.doesNotMatch(read(file), /AiCrew/, `${file} leaves the AI crew link to the card`);
}
assert.match(read("app/data-backup.tsx"), /buildOnlineGameRoute\(\)/);
assert.match(read("components/online-game/AiCrewGamesLink.tsx"), /if \(!games\.length\) return null;/);
assert.equal(
  mentions.filter((file) => /\.tsx$/.test(file) && /buildAiCrewGamesRoute\(\)/.test(read(file))).join(),
  "components/online-game/AiCrewGamesLink.tsx",
  "lib/online-game/importOnlineGames.ts",
  "the only door to the page is the one that hides",
);
assert.doesNotMatch(read("utils/appHubs.ts"), /crew/i);
const page = read("app/ai-crew-games.tsx");
assert.match(page, /"You have no AI crew games\."/);
assert.match(page, /goBackOrReplace\(router, buildHomeRoute\(\)\)/);

// --- the table -----------------------------------------------------------------------------------
const sql = read(MIGRATION).replace(/^--.*$/gm, "");
assert.match(sql, /profile_id uuid not null references public\.profiles\(id\) on update cascade on delete cascade/);
assert.match(sql, /unique \(profile_id, game_id\)/);
assert.match(sql, /check \(octet_length\(result::text\) <= 262144\)/);
assert.match(sql, /alter table public\.ai_crew_games enable row level security;/);
assert.deepEqual(sql.match(/for (?:select|insert|update|delete|all)$/gm), ["for select", "for insert", "for delete"]);
assert.equal((sql.match(/\(\(select auth\.uid\(\)\) = profile_id\)/g) ?? []).length, 3);
assert.match(sql, /revoke all on table public\.ai_crew_games from public, anon, authenticated;/);
assert.doesNotMatch(sql, /grant[^;]*\b(?:anon|public|update|all)\b(?!\.)[^;]*;/i, "nothing for signed-out people, no updates");
assert.match(sql, /before insert or update of profile_id on public\.ai_crew_games\s+for each row execute function private\.refuse_deleted_profile_id\(\);/);
assert.match(sql, /after update of deleted_at on public\.profiles\s+for each row\s+when \(old\.deleted_at is null and new\.deleted_at is not null\)/);
// It only adds. Existing tables, functions and views stay as they are.
assert.doesNotMatch(sql, /\b(?:drop|or replace|truncate|alter function|alter publication|alter table (?!public\.ai_crew_games))\b/i);
for (const table of ["games", "game_participants", "game_rounds", "user_game_drafts", "personal_stats_rollups", "global_stats_rollups"]) {
  assert.doesNotMatch(sql, new RegExp(`public\\.${table}\\b`), table);
}

console.log("ai-crew-games-apart.test.cjs passed");
