import type { AnalyticsRpcClient } from "./internal.ts";
import { sectorName } from "./sectorNames.ts";

export const flightGroups = ["Flights", "Decks", "Cards", "Economy", "Expansions", "Game review"] as const;
export type FlightGroup = (typeof flightGroups)[number];
type Column = { label: string; format: "number" | "percent" | "signed" | "rating" | "correlation" };
const number = (label: string): Column => ({ label, format: "number" });
const percent = (label: string): Column => ({ label, format: "percent" });
const signed = (label: string): Column => ({ label, format: "signed" });

export type FlightSection = {
  id: string; group: FlightGroup; title: string; description: string; sample: string; columns: Column[];
};
const ratingColumns: Column[] = [
  { label: "Effectiveness", format: "rating" }, signed("Observed prestige difference"), signed("Credit difference"),
  number("Games with matches"), number("Flights while owned"),
];
const ratingMethod = "The rating is the difference in net prestige per flight against other flights without the card at the same table, in the same third of the game, role and party size. A published rating needs 8 matched flights across 3 games. Earlier observations are provisional.";
const marketMethod = "A trade-out clears a face-up card from the Armory. The rate uses purchases plus trade-outs. Player percentages count distinct people who had the card on display during their turn or took an Armory action on it, across complete detailed games.";
const marketColumns = [number("Bought"), number("Traded out"), percent("Trade-out rate"), number("Armory action"), number("Reputation action"), number("Taken free"),
  number("Players with access"), number("Buyers"), percent("Buyers (% of players)"), number("Players who traded out"), percent("Trade-outs (% of players)"), number("Games")];
const winMixColumns = (mission: boolean) => [number(mission ? "Successful" : "Wins"), number(mission ? "Failed" : "Other finishes"),
  percent(mission ? "Success rate" : "Win rate"), percent("Crew share"), percent("Advanced share"), percent("Action-granting crew share"), percent("No-action crew share"), number("Games"),
  percent("1-action crew share"), percent("2+ action crew share"), percent("Variable-action crew share"),
  percent("1-draw crew share"),percent("2+ draw crew share"),percent("Variable-draw crew share"),percent("Draw-source share"),percent("Action-source share")];
const associationColumns = (mission: boolean): Column[] => [
  {label:"Correlation (r)",format:"correlation"}, percent(mission ? "Share in successes" : "Share in winners"), percent(mission ? "Share in failures" : "Share in other finishers"),
  number("Mean copies"), percent(mission ? "Success with" : "Win rate with"), percent(mission ? "Success without" : "Win rate without"),
  number("With"), number("Without"), number("Games"), number("Games with variation"),
];
const crewMethod = "Action-granting crew include normal on-play grants and conditional grants such as choices, dice, copies or charges. A crew card that only makes another play free is in the no-grant group.";
const yieldMethod = "One action refunds a normal play. Two or more leave extra actions. Each card counts once, by the positive amounts its own ability can grant. Conditional abilities count in their payout group. Cards that can grant both one and two or more have a separate row.";
const yieldColumns = [number("1-action crew"), percent("1-action crew share"), number("2+ action crew"),
  percent("2+ action crew share"), number("Variable-action crew"), percent("Variable-action crew share")];
const drawGroups = ["1-draw crew","2+ draw crew","Variable-draw crew","On-play draw crew","Conditional draw crew",
  "Crew without draw","Crew with action and draw","All draw sources","All action sources"];
const drawColumns = drawGroups.flatMap(label => [number(label),percent(label+" share")]);
const drawMethod = "A draw is a card taken from your own draw pile into hand. The amounts count before discards. Objective draws, supply gains and cards played straight from the deck are excluded. One, two-or-more, and variable draw crew are separate groups. On-play and conditional describe when they draw.";
const balanceMethod = "Count each card capable of drawing and each card capable of granting actions. Both counts include basic and advanced actions as well as crew. A card with both abilities can contribute to both counts.";
const balanceColumns = (mission:boolean) => [number(mission ? "Successful":"Wins"),number(mission ? "Failed":"Other finishes"),
  percent(mission ? "Success rate":"Win rate"),percent("Draw-source share"),percent("Action-source share"),percent("Crew with both share"),number("Games")];
const isCrewWin = (id:string) => id === "crewActionWins" || id === "crewDrawWins";
const isCrewMission = (id:string) => id === "crewActionMissions" || id === "crewDrawMissions";
const yieldAssociationColumns = (mission: boolean) => [
  ...associationColumns(mission).slice(0, 9), number("Games with a comparison"),
  number(mission ? "Successful missions" : "Wins"), number(mission ? "Failed missions" : "Other finishes"), number("Games with share variation"),
];
const yieldEvidence = "Shares use all cards in the deck. A correlation needs five games in which both the share and the outcome vary. Positive r means higher shares went with more wins or successes.";
const linkMethod = "Correlation ranges from −1 to +1 and compares variation within the same game. Larger absolute values rank first. Publication needs 5 games with variation and at least 5 outcomes on each side.";
export const flightSections: FlightSection[] = [
  {id:"soreliaUnlocks",group:"Expansions",title:"How often does Soreila open?",sample:"Completed Nomad games",
    description:"Each fully recorded, human-played Nomad game counts once. Completing Anomaly Detected opens Soreila for everyone. An attempt counts when the mission succeeds or fails.",
    columns:[percent("Games that unlocked"),number("Unlocked"),number("Stayed locked"),number("Anomaly attempts"),percent("Successful attempts")]},
  {id:"soreliaTiming",group:"Expansions",title:"When does Soreila open?",sample:"Games with an unlock round",
    description:"The median and middle half use the first successful Anomaly Detected in each unlocked game. A round is one rotation of the table.",
    columns:[number("Median round"),number("25th percentile round"),number("75th percentile round")]},
  {id:"soreliaRewards",group:"Expansions",title:"What did Soreila pay out?",sample:"Completed Nomad games",
    description:"Gross contract prestige is shared across the whole party. The later-contract figure excludes Anomaly Detected. Prototype installations and the extra action cards actually taken are counted separately. Bonus-card totals use games with the newer reward tracking.",
    columns:[number("Total Soreila prestige"),number("Prestige after the unlock mission"),number("Games with a prestige ledger"),number("Prototypes installed"),number("Bonus cards taken"),number("Games with bonus-card tracking")]},

  {id:"turnStops",group:"Game review",title:"What ended your turn?",sample:"Player stops",
    description:"Each explicit stop on an unfinished standard mission counts once. The game checks legal plays from hand, including free plays, and checks again with one action when necessary. A teammate can still finish the mission.",
    columns:[percent("Share of player stops"),number("Stops for this reason"),number("All measured stops"),number("Mean actions left"),number("Mean playable hand cards with an action"),number("Games measured")]},
  {id:"missionShortfalls",group:"Game review",title:"What failed missions were missing",sample:"Failed missions",
    description:"Final requirements include rule changes, flexible units, play limits and credit payments. Each failed mission counts once in its party size. A failure can appear under multiple resources. Yours includes parties you flew with.",
    columns:[percent("Share of measured failures"),number("Failures in this group"),number("Measured failures at this party size"),number("Mean units short or over limit"),number("Games measured")]},
  {id:"cardEffects",group:"Game review",title:"What crew and ship parts delivered",sample:"Card turns",
    description:"An ability use includes repeats and activated parts. Draws count cards that reached the owner's hand. A drawn card earns play credit once when played from that hand on the same flight. Measured benefits include owner action grants, free plays from parts and identifiable credit income. Earlier records can supply activations or credits.",
    columns:[number("Ability uses"),number("Actions granted"),number("Cards drawn"),number("Drawn cards played"),percent("Draws played on that flight"),number("Actions saved by parts"),number("Credits earned"),number("Turns with effect measurements"),number("Games")]},
  {id:"armoryRefills",group:"Game review",title:"Who claimed the Armory replacement?",sample:"Trade-outs",
    description:"Follow the next face-up card until a player buys or takes it, it leaves the row, or the game ends. Time on display counts table turns, including zero for a same-turn claim. Older records contribute when the refill can be identified from ordered stock changes.",
    columns:[number("Claimed by the trader"),number("Claimed by another player"),number("Unclaimed at game end"),number("Traded out again"),number("Otherwise left unclaimed"),number("Median turns on display"),number("Games")]},
  {id:"upgradeCopies",group:"Game review",title:"Was a second advanced card worth buying?",sample:"Player finishes",
    description:"Compare zero, one and two-plus copies halfway through complete human games where that upgrade was available. Match table size and five-card deck-size band. Mission success uses flights that player joined after midgame. Two players on the same flight each contribute a player-flight.",
    columns:[percent("Game win rate"),percent("Mean share of deck"),percent("Later mission success"),number("Wins"),number("Player finishes"),number("Successful later player-flights"),number("Later player-flights"),number("Games")]},

  {id:"deckOutcomes",group:"Decks",title:"Winning and other deck compositions",sample:"Player-games",
    description:"Mean card counts and shares halfway through the game and at the finish. Each seat counts once per checkpoint in complete human games. Shares use the whole deck unless marked otherwise. " + crewMethod,
    columns:[number("Deck size"),number("Crew"),percent("Crew share"),number("Advanced actions"),percent("Advanced share"),number("On-play action crew"),
      percent("On-play share"),number("Conditional action crew"),percent("Conditional share"),number("Crew without action grants"),percent("No-grant share"),
      percent("Action-granting share of crew"),number("Unclassified crew"),...yieldColumns,...drawColumns]},
  {id:"crewActionWins",group:"Decks",title:"Crew action returns and game wins",sample:"Player-games",
    description:"Compare the midgame deck shares of winners and other finishers at the same table. " + yieldMethod + " " + yieldEvidence,
    columns:yieldAssociationColumns(false)},
  {id:"crewActionMissions",group:"Decks",title:"Crew action returns and mission success",sample:"Missions",
    description:"Each settled mission counts once. The party's combined deck comes from before the mission turn. Comparisons use parties of the same size within the same game. " + yieldMethod + " " + yieldEvidence,
    columns:yieldAssociationColumns(true)},
  {id:"crewDrawWins",group:"Decks",title:"Card draw and game wins",sample:"Player-games",
    description:"Compare midgame card-draw shares with victory. " + drawMethod,columns:yieldAssociationColumns(false)},
  {id:"crewDrawMissions",group:"Decks",title:"Card draw and mission success",sample:"Missions",
    description:"Compare the combined deck before each mission with its result, by party size. " + drawMethod,columns:yieldAssociationColumns(true)},
  {id:"drawBalanceWins",group:"Decks",title:"Draw and action balance in winning decks",sample:"Player-games",
    description:"Win rates for decks with more draw sources, more action sources or equal numbers at midgame. " + balanceMethod,columns:balanceColumns(false)},
  {id:"drawBalanceMissions",group:"Decks",title:"Draw and action balance on missions",sample:"Missions",
    description:"Mission success by party size and the balance of draw and actions in the combined deck before the turn. " + balanceMethod,columns:balanceColumns(true)},
  {id:"winningMix",group:"Decks",title:"Deck mixes and game wins",sample:"Player-games",
    description:"Midgame decks grouped by crew share, advanced-action share and the proportion of crew that can grant actions. The win rate uses every recorded finisher in a mix.",columns:winMixColumns(false)},
  {id:"winningLinks",group:"Decks",title:"Deck composition correlations with winning",sample:"Player-games",
    description:"Midgame deck share and eventual victory. Each crew group and action family has its own row. " + linkMethod,columns:associationColumns(false)},
  {id:"advancedWins",group:"Decks",title:"Advanced cards most associated with winning",sample:"Player-games",
    description:"Each upgraded action is ranked by the association between its midgame share and winning at tables with upgrades enabled. Winner and other-finisher shares include decks with zero copies. Ranking also needs 5 decks with and 5 without the card. " + linkMethod,columns:associationColumns(false)},
  {id:"missionOutcomes",group:"Decks",title:"Decks on successful and failed missions",sample:"Missions",
    description:"Each settled mission counts once. The party’s combined deck uses the most recent snapshots before its turn. Compare solo or equal-size parties. Resource families include their advanced versions.",
    columns:[number("Party deck size"),number("Crew"),percent("Crew share"),number("Advanced cards"),percent("Advanced share"),percent("On-play action crew"),
      percent("Conditional action crew"),percent("No-grant crew"),percent("Reactors"),percent("Thrusters"),percent("Shields"),percent("Damage"),percent("Misses"),percent("Action-granting share of crew"),number("Games"),...yieldColumns,...drawColumns]},
  {id:"missionMix",group:"Decks",title:"Party compositions and mission success",sample:"Missions",
    description:"Successes and failures by party size, crew share, advanced-action share and how much of the crew can grant actions. A party’s total card count is the denominator.",columns:winMixColumns(true)},
  {id:"missionLinks",group:"Decks",title:"Card shares associated with mission success",sample:"Missions",
    description:"Pre-turn shares of crew types, action families and individual advanced cards compared with settled mission outcomes within each party size. " + linkMethod,columns:associationColumns(true)},
  { id: "net", group: "Flights", title: "Net prestige per flight", sample: "Flights",
    description: "Contract earnings after actual prestige losses, including failed missions. Solo leaders, allied leaders and helpers are compared separately.",
    columns: [signed("Net prestige"), number("Credits per flight"), percent("Success"), number("Successful flights"), number("Games"),
      number("Prestige earned per flight"), number("Prestige lost to hazards per flight")] },
  { id: "choices", group: "Flights", title: "Contract choice and follow-through", sample: "Legal opportunities",
    description: "Each selectable contract counts once per leader turn. Launch rate uses concluded discussions. Success rate uses settled launches.",
    columns: [percent("Chosen when available"), percent("Launched after discussion"), percent("Success once flown"), number("Turns chosen"), number("Closed attempts"), number("Settled flights")] },
  { id: "partners", group: "Flights", title: "Partner contribution and reward", sample: "Joint flights",
    description: "Leader is listed first. Compare helper earnings with the same leader’s other helpers on the same contract and party size. Shield and damage are recorded contributions per flight.",
    columns: [signed("Helper net prestige"), signed("Comparable helpers"), number("Helper credits"), number("Shields"), number("Damage"), number("Dice accepted"), signed("Leader net prestige"), number("Leader credits")] },
  { id: "hazards", group: "Flights", title: "Hazard protection", sample: "Settled rolls",
    description: "Compare the first roll with the final roll after changes, unblocked hazards, and prestige actually lost. A player at zero can take a hazard without losing prestige.",
    columns: [number("Dice on first roll"), number("First-roll hazards"), number("Final hazards"), number("Unblocked"), number("Prestige lost"), number("Known losses")] },
  { id: "late", group: "Flights", title: "Late-game assists", sample: "Assists",
    description: "The leader began one or two prestige short of the target. Count whether they won before the helper next led a turn. Fixed-round games are excluded.",
    columns: [percent("Leader won before next turn"), signed("Helper net prestige"), number("Helper credits"), number("Leader wins before next turn")] },
  { id: "crew", group: "Cards", title: "Crew effectiveness", sample: "Matched flights",
    description: ratingMethod, columns: ratingColumns },
  { id: "parts", group: "Cards", title: "Ship-part effectiveness", sample: "Matched flights",
    description: "Passive and activated parts qualify throughout their installed time. " + ratingMethod, columns: ratingColumns },
  { id: "crewMarket", group: "Cards", title: "Crew bought or traded out", sample: "Buy or trade decisions",
    description: marketMethod, columns: marketColumns },
  { id: "partMarket", group: "Cards", title: "Ship parts bought or traded out", sample: "Buy or trade decisions",
    description: marketMethod, columns: marketColumns },
  { id: "cardMoves", group: "Cards", title: "Owned card transfers and replacements", sample: "Acquisitions",
    description: "Track what entered and left players’ holdings in complete detailed games. Player transfers include gifts and exchanges. Installed parts replaced, other removals and free gains each have their own count.",
    columns: [number("Bought"), number("Received from a player"), number("Sent to a player"), number("Replaced on ship"), number("Otherwise removed"), number("Other free gains")] },
  { id: "purchase", group: "Cards", title: "Purchase to first use", sample: "First purchases",
    description: "Of first purchases of crew, upgraded actions and activated parts, how many saw direct use before game end or removal? Wait is measured in the buyer’s flights, among purchases used.",
    columns: [number("Used at least once"), percent("Use rate"), number("Median flights to use"), number("Average price")] },
  { id: "decks", group: "Cards", title: "Deck consistency and combinations", sample: "Flights",
    description: "Compare the preceding deck snapshot with the first two directly played cards and the resources supplied during the flight.",
    columns: [number("Mean deck size"), percent("Miss share"), percent("Reactor then Thruster"), percent("Supplied shield"), percent("Supplied damage")] },
  { id: "armory", group: "Economy", title: "Armory demand", sample: "Appearances",
    description: "Follow every appearance through purchase, free acquisition, exchange or game end. The median is measured in table turns for appearances that ended.",
    columns: [number("Bought"), number("Gained free"), number("Left row unclaimed"), number("Still on sale"), number("Median turns on sale")] },
  { id: "stock", group: "Economy", title: "Upgrade stockouts", sample: "Games sold out",
    description: "The first turn each upgraded action supply reached zero, among games where it sold out.", columns: [number("Median first sellout turn")] },
  { id: "cash", group: "Economy", title: "Credit income and spending", sample: "Transactions",
    description: "Actual credits earned and spent by source, including contract roles, Base, cards, purchases and exchanges.",
    columns: [number("Credits earned"), number("Credits spent")] },
  { id: "cashTiming", group: "Economy", title: "Purchase timing and unspent credits", sample: "Player-games",
    description: "Time to first purchase among buyers, and mean credits held at game end among finishers.",
    columns: [number("Median first purchase turn"), number("Mean credits at finish")] },
  { id: "objectives", group: "Cards", title: "Objective draft value", sample: "Resolved offers",
    description: "Your own verified seat’s offers, keeps and claims. Automatic claims count. Gifted objectives are excluded from the draft rate.",
    columns: [percent("Kept when offered"), percent("Scored when kept"), number("Median turns to score"), number("Kept"), number("Scored")] },
  { id: "reputation", group: "Expansions", title: "Faction reputation", sample: "Faction changes",
    description: "Reputation by faction and reason. A purchase split across two factions counts once in the payment column.",
    columns: [number("Gained"), number("Spent"), number("Lost"), number("Payments")] },
  { id: "sectors", group: "Expansions", title: "Nomad destination returns", sample: "Arrivals",
    description: "Leader choices, event reroutes and forced movement have separate counts. Earnings and success use settled flights at the final voluntary destination on a turn.",
    columns: [number("Travel or Base"), number("Optional reroutes"), number("Forced moves"), signed("Net prestige"), number("Credits"), percent("Success")] },
  { id: "events", group: "Expansions", title: "Event choices", sample: "Decisions",
    description: "Share of recorded responses to each event, including declines. Unavailable options do not count.", columns: [percent("Share of responses")] },
  { id: "policies", group: "Expansions", title: "Policy votes", sample: "Tallies",
    description: "Support among final votes cast, adoption among tallies, and the number of tiebreak decisions.",
    columns: [percent("Votes for"), percent("Passed"), number("Tiebreaks"), number("Votes cast")] },
  { id: "contests", group: "Expansions", title: "Contest results", sample: "Entries",
    description: "First and second places and prizes by contract and recorded play position. Each seat is a competitor.",
    columns: [number("Firsts"), number("Seconds"), number("Mean prize prestige"), number("Mean prize credits")] },
];

export type DecisionTurn = { gameId: string; turn: number; card: string | null; note: string; chartTurn: number | null };
export type FlightRow = { turns?: DecisionTurn[]; relatedCard?: string | null; cohort?: FlightScope; section: string; name: string; card: string | null; cardName: string | null; n: number; values: (number | null)[] };
export type FlightReport = { soreliaAvailable?: boolean; games: number; complete: number; archived: number; verified: number; rows: FlightRow[] };

export async function getTableFlightStatistics(client: AnalyticsRpcClient, size: number | null): Promise<FlightReport> {
  const { data, error } = await client.rpc<FlightReport>("get_table_flight_statistics", { p_size: size });
  if (error || !data || !Array.isArray(data.rows)) throw new Error(error?.message || "Game statistics could not be loaded.");
  return data;
}

function readable(value: string) {
  return value.replace(/^([pcwoe])-(?:(b|bt|dm|fe|in|no|ov|sh|st)-)?/, "").replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[:_-]+/g, " ").replace(/^./, first => first.toUpperCase());
}
export function flightRowTitle(row: FlightRow) {
  let label = row.name ? readable(row.name) : "";
  if (row.section === "sectors") label = sectorName(row.name) ?? label;
  if (row.section === "events" && row.name?.startsWith("travel:")) {
    const sector = sectorName(row.name.slice("travel:".length));
    if (sector) label = "Travel to " + sector;
  }
  return [row.cardName || (row.card ? readable(row.card) : ""), label, row.cohort ? flightScopeLabels[row.cohort] : ""].filter(Boolean).join(" · ");
}
export function flightRows(report: FlightReport, section: FlightSection) {
  const rating = section.id === "crew" || section.id === "parts";
  const yieldComparison = isCrewMission(section.id) || isCrewWin(section.id);
  return report.rows.filter(row => row.section === section.id).sort((a,b) => {
    if (section.columns[0]?.format === "correlation" && !yieldComparison) {
      const left = a.values[0], right = b.values[0];
      if (left != null && right != null && Math.abs(left) !== Math.abs(right)) return Math.abs(right) - Math.abs(left);
      if ((left == null) !== (right == null)) return left == null ? 1 : -1;
    }
    if (section.id === "crewMarket" || section.id === "partMarket") {
      const swaps = (b.values[1] ?? 0) - (a.values[1] ?? 0);
      if (swaps) return swaps;
    }
    if (rating) {
      const left = a.values[0], right = b.values[0];
      if (left != null && right != null && left !== right) return right - left;
      if ((left == null) !== (right == null)) return left == null ? 1 : -1;
    }
    return b.n - a.n || flightRowTitle(a).localeCompare(flightRowTitle(b));
  });
}
export function flightValue(row: FlightRow, column: Column, index: number) {
  const value = row.values[index];
  if (value == null && column.format === "correlation" && (isCrewWin(row.section) || isCrewMission(row.section))) {
    if (row.values[11] === 0) return isCrewMission(row.section) ? "No failures observed" : "No other finishes";
    if (row.values[10] === 0) return isCrewMission(row.section) ? "No successes observed" : "No wins observed";
    if (row.values[12] === 0) return "No share variation";
    return row.values[9] ? "Provisional" : "No within-game comparison";
  }
  if (value == null && column.format === "correlation") return row.values[9] ? "Provisional" : "No variation";
  if (value == null) return column.format === "rating" ? (row.n ? "Provisional" : "Unrated") : "—";
  const quantity = column.format === "percent" ? value * 100 : value;
  const prefix = (column.format === "signed" || column.format === "rating" || column.format === "correlation") && quantity > 0 ? "+" : "";
  return prefix + quantity.toLocaleString("en-US",{ maximumFractionDigits: column.format === "percent" ? 1 : 2 })
    + (column.format === "percent" ? "%" : "");
}
export function flightCoverage(report: FlightReport) {
  const count = (n: number, label: string) => n + " " + label + (n === 1 ? "" : "s");
  return [count(report.games, "saved game"), count(report.complete, "complete detailed record"), count(report.archived, "archived replay")].join(" · ");
}

export type FlightComparison = { yours: FlightReport; global: FlightReport };
export type GameOutcome = { games: number; finishes: number; wins: number; winRate: number | null };
export type GameOutcomeComparison = { yours: GameOutcome; global: GameOutcome };
export const flightScopeLabels = { yours: "Yours", global: "Global" } as const;
export const flightScopes = ["yours","global"] as const;
export type FlightScope = (typeof flightScopes)[number];

export async function getTableFlightComparison(client: AnalyticsRpcClient, size: number | null): Promise<FlightComparison> {
  const { data, error } = await client.rpc<FlightComparison>("get_table_flight_comparison", { p_size: size });
  if (error || !data || !Array.isArray(data.yours?.rows) || !Array.isArray(data.global?.rows))
    throw new Error(error?.message || "Flight comparisons could not be loaded.");
  return data;
}
export async function getGameOutcomeComparison(client: AnalyticsRpcClient): Promise<GameOutcomeComparison> {
  const { data, error } = await client.rpc<GameOutcomeComparison>("get_game_outcome_comparison", {});
  if (error || !data?.yours || !data.global) throw new Error(error?.message || "Game outcomes could not be loaded.");
  return data;
}
export function outcomeRate(row: GameOutcome) {
  return row.winRate == null ? "—" : row.winRate.toLocaleString("en-US",{style:"percent",maximumFractionDigits:1});
}

export type PairedFlightRow = { key: string; title: string; yours?: FlightRow; global?: FlightRow };
export function pairFlightRows(comparison: FlightComparison, section: FlightSection): PairedFlightRow[] {
  const pairs = new Map<string,PairedFlightRow>();
  for (const scope of ["global","yours"] as const) {
    for (const row of flightRows(comparison[scope],section)) {
      const key = JSON.stringify([row.card,row.name]);
      const pair = pairs.get(key) ?? {key,title:flightRowTitle(row)};
      pair[scope] = row;
      pairs.set(key,pair);
    }
  }
  return [...pairs.values()];
}
export function comparisonChartRows(comparison: FlightComparison, section: FlightSection): FlightRow[] {
  return pairFlightRows(comparison, section).flatMap(pair =>
    flightScopes.flatMap(cohort => {
      const row = pair[cohort];
      return row ? [{ ...row, cohort }] : [];
    }),
  );
}

export function comparisonMethod(section: FlightSection) {
  if (section.id.startsWith("sorelia")) return "Yours includes the Nomad tables where you played, whoever opened Soreila. Global includes all eligible recorded tables. Rewards are totals for the entire table.";
  if (section.group === "Game review") return section.id === "missionShortfalls"
    ? "Yours includes missions you joined. Global includes every eligible party of the same size."
    : "Yours follows your seat. Global includes every eligible seat in finished human Table games.";
  if (["armory","stock","policies"].includes(section.id)) return "Yours covers shared outcomes at your tables. Global covers all eligible tables.";
  if (section.id === "partners") return "Yours includes flights where you were the helper or the leader. Global groups partnerships by party size.";
  if (section.id === "objectives") return "Yours uses your verified seat. Global combines resolved offers from at least five verified drafters per objective.";
  if (section.id.startsWith("mission") || isCrewMission(section.id) || section.id === "drawBalanceMissions")
    return "Yours includes missions you joined. Both columns use the whole party’s deck before the turn and compare parties of equal size.";
  if (["crewActionWins","crewDrawWins","winningLinks","advancedWins"].includes(section.id))
    return "Yours compares your midgame decks across games of the same table size. Global compares players within each game. A published correlation requires variation and at least five wins and five other finishes.";
  return "Yours uses your recorded seat. Global includes all eligible seats, including yours.";
}

export function flightDescription(section: FlightSection, comparing: boolean) {
  if (!comparing) return section.description;
  if (section.id === "crewActionWins") return "Midgame composition and eventual victory. " + yieldMethod;
  if (section.id === "winningLinks" || section.id === "advancedWins") return section.description.split("Correlation ranges")[0]!.trim();
  if (section.id === "objectives") return "Draft keeps, claims, and turns to score after keeping an objective.";
  if (section.id === "partners") return "Helper contribution and earnings alongside the leader’s reward and comparable helpers.";
  return section.description;
}

export async function getMyGameFlightSummary(client: AnalyticsRpcClient, gameId: string): Promise<FlightReport | null> {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(gameId)) return null;
  const {data,error}=await client.rpc<FlightReport>("get_my_game_flight_summary",{p_game:gameId});
  if (error) throw new Error(error.message || "Selected game observations could not be loaded.");
  return data && Array.isArray(data.rows) ? data : null;
}
