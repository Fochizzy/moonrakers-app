import {simulatedGames} from "./cardSimulation.ts";
import {flightCardById} from "./flightCardExplorer.ts";

type Counts = [matched:number, games:number, wins:number, peerWins:number];
type SimulationSnapshot = {
  version:1;
  games:number;
  selfPlay:number;
  testing:number;
  updated:number;
  midgameOwners:Record<string,Counts>;
  firstPurchases:Record<string,Counts>;
};
export type CardSimulations = SimulationSnapshot & {previous?:SimulationSnapshot};

const count = (n:unknown): n is number => typeof n==="number" && Number.isSafeInteger(n) && n>=0;
const record = (value:unknown): value is Record<string,unknown> =>
  !!value && typeof value==="object" && !Array.isArray(value);

function readCounts(value:unknown, games:number, stages:boolean):Record<string,Counts> {
  if(!record(value)) throw new Error("Missing card comparisons");
  const rows:Record<string,Counts>={};
  for(const [key,row] of Object.entries(value)) {
    const match=(stages ? /^([wp]-[a-z0-9-]+)\/[012]$/ : /^([wp]-[a-z0-9-]+)$/).exec(key);
    if(!match || !Array.isArray(row) || row.length!==4) throw new Error("Invalid card comparison");
    const [matched,n,wins,peers]=row;
    if(!count(n) || !n || n>games || !count(matched) || matched<n || matched>5*n ||
        !count(wins) || wins>matched || !Number.isFinite(peers) || peers<0 || peers>matched+1e-6)
      throw new Error("Invalid card comparison totals");
    // New prints may ship on the Table before an installed app knows them.
    if(flightCardById.has(match[1]!)) rows[key]=[matched,n,wins,peers];
  }
  return rows;
}

function readSnapshot(data:unknown):SimulationSnapshot {
  if(!record(data) || data.version!==1) throw new Error("Unknown simulation format");
  const {games,selfPlay,testing,updated,midgameOwners,firstPurchases}=data;
  if(!count(games) || !count(selfPlay) || !count(testing) || games!==selfPlay+testing ||
      !count(updated) || (games===0)!==(updated===0)) throw new Error("Invalid simulation totals");
  return {version:1,games,selfPlay,testing,updated,
    midgameOwners:readCounts(midgameOwners,games,false),firstPurchases:readCounts(firstPurchases,games,true)};
}

// Older servers only provide current totals. An unavailable or inconsistent
// comparison must not turn a valid current ranking into an offline one.
export function parseCardSimulations(data:unknown):CardSimulations {
  const current=readSnapshot(data);
  if(!record(data) || !record(data.previous) || "previous" in data.previous) return current;
  let previous:SimulationSnapshot;
  try { previous=readSnapshot(data.previous); }
  catch { return current; }
  if(previous.games>=current.games || previous.updated>=current.updated ||
     previous.testing>current.testing || previous.selfPlay>current.selfPlay) return current;
  for(const field of ["midgameOwners","firstPurchases"] as const) {
    for(const [key,counts] of Object.entries(previous[field])) {
      const latest=current[field][key];
      if(!latest || counts.some((n,i)=>n>latest[i]!)) return current;
    }
  }
  return {...current,previous};
}

// This public snapshot has no account or table context. Never send a session
// cookie, page URL, player filters or credentials to the Table.
export async function getCardSimulations():Promise<CardSimulations> {
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),4000);
  try {
    const response=await fetch("https://play.moonrakersapp.org/api/card-rankings",{
      credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",signal:controller.signal,
    });
    if(!response.ok) throw new Error("Card simulations unavailable");
    return parseCardSimulations(await response.json());
  } finally {
    clearTimeout(timeout);
  }
}

const format=(n:number)=>n.toLocaleString("en-US");
export function simulationSummary(live?:CardSimulations|null) {
  const baseline=format(simulatedGames);
  if(!live) return baseline+" simulated games included. "+(live===null ? "Live results unavailable." : "Checking for new results…");
  return format(simulatedGames+live.games)+" simulated games · "+baseline+" bundled + "+format(live.games)+
    " online ("+format(live.selfPlay)+" self-play, "+format(live.testing)+" AI comparison)";
}
