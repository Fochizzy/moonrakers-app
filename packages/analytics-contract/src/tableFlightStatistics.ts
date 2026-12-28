import type { AnalyticsRpcClient } from "./internal.ts";

export const flightGroups = ["Flights", "Decks", "Cards", "Economy", "Expansions"] as const;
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
  number("Players with access"), number("Buyers"), percent("Buyers (% of players)"), number("Players who traded out"), percent("Trade-outs (% of players)")];
const winMixColumns = (mission: boolean) => [number(mission ? "Successful" : "Wins"), number(mission ? "Failed" : "Other finishes"),
  percent(mission ? "Success rate" : "Win rate"), percent("Crew share"), percent("Advanced share"), percent("Action-granting crew share"), percent("No-action crew share"), number("Games"),
  percent("1-action crew share"), percent("2+ action crew share"), percent("Variable-action crew share")];
const associationColumns = (mission: boolean): Column[] => [
  {label:"Correlation (r)",format:"correlation"}, percent(mission ? "Share in successes" : "Share in winners"), percent(mission ? "Share in failures" : "Share in other finishers"),
  number("Mean copies"), percent(mission ? "Success with" : "Win rate with"), percent(mission ? "Success without" : "Win rate without"),
  number("With"), number("Without"), number("Games"), number("Games with variation"),
];
const crewMethod = "Action-granting crew include normal on-play grants and conditional grants such as choices, dice, copies or charges. A crew card that only makes another play free is in the no-grant group.";
const yieldMethod = "One action refunds a normal play. Two or more leave extra actions. Each card counts once, by the positive amounts its own ability can grant. Conditional abilities count in their payout group. Cards that can grant both one and two or more have a separate row.";
const yieldColumns = [number("1-action crew"), percent("1-action crew share"), number("2+ action crew"),
  percent("2+ action crew share"), number("Variable-action crew"), percent("Variable-action crew share")];
const yieldAssociationColumns = (mission: boolean) => [
  ...associationColumns(mission).slice(0, 9), number("Games with a comparison"),
  number(mission ? "Successful missions" : "Wins"), number(mission ? "Failed missions" : "Other finishes"), number("Games with share variation"),
];
const yieldEvidence = "Shares use all cards in the deck. A correlation needs five games in which both the share and the outcome vary. Positive r means higher shares went with more wins or successes.";
const linkMethod = "Correlation ranges from −1 to +1 and compares variation within the same game. Larger absolute values rank first. Publication needs 5 games with variation and at least 5 outcomes on each side.";
export const flightSections: FlightSection[] = [
  {id:"deckOutcomes",group:"Decks",title:"Winning and other deck compositions",sample:"Player-games",
    description:"Mean card counts and shares halfway through the game and at the finish. Each seat counts once per checkpoint in complete human games. Shares use the whole deck unless marked otherwise. " + crewMethod,
    columns:[number("Deck size"),number("Crew"),percent("Crew share"),number("Advanced actions"),percent("Advanced share"),number("On-play action crew"),
      percent("On-play share"),number("Conditional action crew"),percent("Conditional share"),number("Crew without action grants"),percent("No-grant share"),
      percent("Action-granting share of crew"),number("Unclassified crew"),...yieldColumns]},
  {id:"crewActionWins",group:"Decks",title:"Crew action returns and game wins",sample:"Player-games",
    description:"Compare the midgame deck shares of winners and other finishers at the same table. " + yieldMethod + " " + yieldEvidence,
    columns:yieldAssociationColumns(false)},
  {id:"crewActionMissions",group:"Decks",title:"Crew action returns and mission success",sample:"Missions",
    description:"Each settled mission counts once. The party's combined deck comes from before the mission turn. Comparisons use parties of the same size within the same game. " + yieldMethod + " " + yieldEvidence,
    columns:yieldAssociationColumns(true)},
  {id:"winningMix",group:"Decks",title:"Deck mixes and game wins",sample:"Player-games",
    description:"Midgame decks grouped by crew share, advanced-action share and the proportion of crew that can grant actions. The win rate uses every recorded finisher in a mix.",columns:winMixColumns(false)},
  {id:"winningLinks",group:"Decks",title:"Deck composition correlations with winning",sample:"Player-games",
    description:"Midgame deck share and eventual victory. Each crew group and action family has its own row. " + linkMethod,columns:associationColumns(false)},
  {id:"advancedWins",group:"Decks",title:"Advanced cards most associated with winning",sample:"Player-games",
    description:"Each upgraded action is ranked by the association between its midgame share and winning at tables with upgrades enabled. Winner and other-finisher shares include decks with zero copies. Ranking also needs 5 decks with and 5 without the card. " + linkMethod,columns:associationColumns(false)},
  {id:"missionOutcomes",group:"Decks",title:"Decks on successful and failed missions",sample:"Missions",
    description:"Each settled mission counts once. The party’s combined deck uses the most recent snapshots before its turn. Compare solo or equal-size parties. Resource families include their advanced versions.",
    columns:[number("Party deck size"),number("Crew"),percent("Crew share"),number("Advanced cards"),percent("Advanced share"),percent("On-play action crew"),
      percent("Conditional action crew"),percent("No-grant crew"),percent("Reactors"),percent("Thrusters"),percent("Shields"),percent("Damage"),percent("Misses"),percent("Action-granting share of crew"),number("Games"),...yieldColumns]},
  {id:"missionMix",group:"Decks",title:"Party compositions and mission success",sample:"Missions",
    description:"Successes and failures by party size, crew share, advanced-action share and how much of the crew can grant actions. A party’s total card count is the denominator.",columns:winMixColumns(true)},
  {id:"missionLinks",group:"Decks",title:"Card shares associated with mission success",sample:"Missions",
    description:"Pre-turn shares of crew types, action families and individual advanced cards compared with settled mission outcomes within each party size. " + linkMethod,columns:associationColumns(true)},
  { id: "net", group: "Flights", title: "Net prestige per flight", sample: "Flights",
    description: "Contract earnings after actual prestige losses, including failed missions. Solo leaders, allied leaders and helpers are compared separately.",
    columns: [signed("Net prestige"), number("Credits per flight"), percent("Success")] },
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

export type FlightRow = { section: string; name: string; card: string | null; cardName: string | null; n: number; values: (number | null)[] };
export type FlightReport = { games: number; complete: number; archived: number; verified: number; rows: FlightRow[] };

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
  return [row.cardName || (row.card ? readable(row.card) : ""), row.name ? readable(row.name) : ""].filter(Boolean).join(" · ");
}
export function flightRows(report: FlightReport, section: FlightSection) {
  const rating = section.id === "crew" || section.id === "parts";
  const yieldComparison = section.id === "crewActionMissions" || section.id === "crewActionWins";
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
  if (value == null && column.format === "correlation" && (row.section === "crewActionWins" || row.section === "crewActionMissions")) {
    if (row.values[11] === 0) return row.section === "crewActionMissions" ? "No failures observed" : "No other finishes";
    if (row.values[10] === 0) return row.section === "crewActionMissions" ? "No successes observed" : "No wins observed";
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
