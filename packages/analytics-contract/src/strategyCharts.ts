import type {CardSimulations} from "./liveCardSimulations.ts";
import {canonicalFlightCardId, type CardKind} from "./flightCardExplorer.ts";
import {collectCardPlay, rankFlightCards, type CardPlay, type RankedCard} from "./cardRankings.ts";
import {getTableFlightComparison, type FlightComparison, type FlightReport} from "./tableFlightStatistics.ts";
import type {AnalyticsRpcClient} from "./internal.ts";

export const strategyViews = [
  {key:"stages", label:"Card timing"}, {key:"engine", label:"Actions vs draw"}, {key:"shortfalls", label:"Mission gaps"},
  {key:"associations", label:"Wins and missions"}, {key:"armory", label:"Armory trade-outs"}, {key:"returns", label:"Contract returns"},
] as const;
export type StrategyView = typeof strategyViews[number]["key"];
export const strategyScopes = [{key:"global",label:"Global"}, {key:"yours",label:"Yours"}] as const;
export type StrategyScope = typeof strategyScopes[number]["key"];
export const strategyOutcomes = [{key:"game",label:"Game wins"}, {key:"mission",label:"Mission success"}] as const;
export type StrategyOutcome = typeof strategyOutcomes[number]["key"];
export const strategyStages = ["Early","Middle","Late"] as const;
export const shareBands = ["0%",">0–10%",">10–20%",">20%"] as const;
export const partySizes = [1,2,3,4,5] as const;
export const gapResources = [
  {key:"shield",label:"Shield"}, {key:"reactor",label:"Reactor"}, {key:"thruster",label:"Thruster"},
  {key:"damage",label:"Damage"}, {key:"crew",label:"Crew"},
] as const;
export type Resource = typeof gapResources[number]["key"];
export const stageCaption = "Each point shows the grade for buying in that third of a completed game. Paid Armory buys come from recorded players. Bot buyers come from simulations across all table sizes.";
export const engineCaption = {
  game:"Each finish uses one player’s deck at the midpoint. The cell shows how often players with that deck mix won.",
  mission:"Each attempt uses the combined decks of everyone on the mission just before launch. Yours includes missions you joined.",
};
export const engineRules = "Both axes use a share of the whole deck. Conditional grants count when their positive payout is always two or more. Variable payouts have their own category in Flight statistics.";
export const gapCaption = "A cell counts failed missions that missed exactly one unit of that resource and met every other requirement. The denominator is all failures of that party size with a recorded final gap.";
export function strategyView(value: unknown): StrategyView {
  return strategyViews.find(view=>view.key===value)?.key ?? "stages";
}

export function strategyTableSize(value:unknown):number|null {
  return (typeof value==="number" || typeof value==="string") && /^[2-5]$/.test(String(value)) ? Number(value) : null;
}
export function strategyOutcome(value:unknown):StrategyOutcome {
  return value==="mission" ? "mission" : "game";
}
export function strategyStage(value:unknown) {
  return strategyStages.find(stage=>stage===value);
}

export type CountSample = {hits:number;total:number;games:number};
export type ContractCount = {id:string;name:string;count:number};
type GapRow = {total:number;games:number;contracts:Partial<Record<Resource,ContractCount[]>>};
export type StrategyScopeData = {
  play:Record<string,CardPlay>; stageGames:number[]; purchases:Record<string,number[]>;
  engine:Record<StrategyOutcome,Record<string,CountSample>>; gaps:Record<number,GapRow>;
};
export type StrategyData = Record<StrategyScope,StrategyScopeData> & {reports:FlightComparison};

export function strategyScopeData(report:FlightReport):StrategyScopeData {
  const data:StrategyScopeData = {play:collectCardPlay(report),stageGames:[0,0,0],purchases:{},engine:{game:{},mission:{}},gaps:{}};
  for (const row of report.rows) {
    const [a,b,hits,games]=row.values;
    if (a==null) continue;
    switch(row.section) {
      case "strategyStageCoverage":
        data.stageGames[a]=row.n;
        break;
      case "strategyPaid": {
        const id=canonicalFlightCardId(row);
        if (id) {
          const stages=data.purchases[id] ??= [0,0,0];
          stages[a]=(stages[a] ?? 0)+row.n;
        }
        break;
      }
      case "strategyEngineGame":
      case "strategyEngineMission":
        if(b!=null && hits!=null && games!=null && row.n>0)
          data.engine[row.section==="strategyEngineGame"?"game":"mission"][a+"/"+b]={hits,total:row.n,games};
        break;
      case "strategyShortParty": {
        const party=data.gaps[a] ??= {total:0,games:0,contracts:{}};
        party.total=row.n;
        party.games=b ?? 0;
        break;
      }
      case "strategyShortContract": {
        const resource=gapResources.find(r=>r.key===row.name);
        if (!resource || !row.card) break;
        const party=data.gaps[a] ??= {total:0,games:0,contracts:{}};
        (party.contracts[resource.key] ??= []).push({id:row.card,name:row.cardName || row.card,count:row.n});
        break;
      }
    }
  }
  return data;
}

export function strategyData(comparison:FlightComparison):StrategyData {
  return {yours:strategyScopeData(comparison.yours),global:strategyScopeData(comparison.global),reports:comparison};
}
export async function getStrategyCharts(client:AnalyticsRpcClient,size:number|null=null):Promise<StrategyData> {
  return strategyData(await getTableFlightComparison(client,size));
}

export type StagePoint = {stage:typeof strategyStages[number];grade:RankedCard["tier"];score:number;buys:number|null;bots:number;games:number};
export type StageLine = {card:RankedCard["card"];timing:string;window:string;points:StagePoint[]};
export function stageLines(kind:CardKind,data?:StrategyScopeData,live?:CardSimulations|null):StageLine[] {
  const byStage=strategyStages.map(stage=>new Map(rankFlightCards(kind,data?.play,stage,live).map(row=>[row.card.id,row])));
  return rankFlightCards(kind,data?.play,"Overall",live).map(row=>({
    card:row.card,window:row.window,timing:row.timing,
    points:strategyStages.map((stage,i)=>{
      const grade=byStage[i]!.get(row.card.id)!;
      const games=data?.stageGames[i] ?? 0;
      return {stage,grade:grade.tier,score:grade.score,games,buys:games ? data?.purchases[row.card.id]?.[i] ?? 0 : null,
        bots:grade.simulation?.holders ?? 0};
    }),
  }));
}
export function stageCoordinates(points:StagePoint[]) {
  return points.map((point,index)=>({x:50+index*100,y:79-point.score*0.68}));
}
export function gapCell(data:StrategyScopeData|undefined,party:number,resource:Resource) {
  const row=data?.gaps[party];
  const contracts=(row?.contracts[resource] ?? []).slice().sort((a,b)=>b.count-a.count || a.name.localeCompare(b.name,"en"));
  const sample:CountSample|undefined=row?.total ? {hits:contracts.reduce((n,c)=>n+c.count,0),total:row.total,games:row.games} : undefined;
  return {sample,contracts};
}
export function sampleRate(sample?:CountSample) {
  return sample?.total ? (100*sample.hits/sample.total).toLocaleString("en-US",{maximumFractionDigits:1})+"%" : "—";
}
export function sampleDetail(sample:CountSample|undefined,unit:string) {
  return sample?.total ? sampleRate(sample)+" · "+sample.hits+" of "+sample.total+" "+unit+" · "+sample.games+
    (sample.games===1?" game":" games") : "No sample";
}
export const missionHeatMeasures=[{key:"rate",label:"Success rate"},{key:"games",label:"Number of games"}] as const;
export type MissionHeatMeasure=typeof missionHeatMeasures[number]["key"];
export function missionHeatMeasure(value:unknown):MissionHeatMeasure {return value==="games"?"games":"rate";}
export const gameCountCaption="A game counts once per deck mix, even when its party uses that mix on several missions. A game can appear in more than one cell.";
export const gameCountScale=[
  {min:1,label:"1",color:"#394259"},{min:2,label:"2–4",color:"#434e77"},
  {min:5,label:"5–9",color:"#525c94"},{min:10,label:"10+",color:"#6564a5"},
] as const;
const countedGames=(n:number)=>n.toLocaleString("en-US")+(n===1?" game":" games");

export function heatmapCell(sample:CountSample|undefined,unit:string,mode:"rate"|"missionRate"|"games",loaded:boolean) {
  const detail=sampleDetail(sample,unit);
  if(mode==="games") {
    const games=sample?.games ?? 0;
    let color="transparent";
    for(const band of gameCountScale) if(games>=band.min) color=band.color;
    return {value:loaded?games.toLocaleString("en-US"):"–",caption:"",color,
      description:loaded?(sample?countedGames(games)+", "+detail:"0 games, No sample"):"No sample"};
  }
  return {value:sampleRate(sample),caption:mode==="missionRate" && sample?countedGames(sample.games):"",
    color:cellColor(sample),description:detail};
}

export function cellColor(sample?:CountSample) {
  if (!sample?.total) return "transparent";
  const rate=sample.hits/sample.total;
  return rate===0?"#23303a":rate<=0.25?"#234147":rate<=0.5?"#205658":rate<=0.75?"#266967":"#24756a";
}
export function defaultEngineCell(data:StrategyScopeData|undefined,outcome:StrategyOutcome) {
  return Object.entries(data?.engine[outcome] ?? {}).sort((a,b)=>b[1].total-a[1].total || a[0].localeCompare(b[0]))[0]?.[0] ?? "0/0";
}
export function defaultGapCell(data?:StrategyScopeData):{party:number;resource:Resource} {
  let best={party:1,resource:"shield" as Resource}, hits=-1, total=-1;
  for(const party of partySizes) for(const resource of gapResources) {
    const s=gapCell(data,party,resource.key).sample;
    if(s && (s.hits>hits || (s.hits===hits && s.total>total))) {
      best={party,resource:resource.key};hits=s.hits;total=s.total;
    }
  }
  return best;
}

type MatrixCell = {key:string;label:string;sample:CountSample|undefined};
type Matrix = {
  columns:readonly string[]; rows:{label:string;cells:MatrixCell[]}[]; selection:string; heading:string;
  unit:string; detail:Record<StrategyScope,CountSample|undefined>; contracts:ContractCount[];
};
export function strategyMatrix(view:"engine"|"shortfalls", data:StrategyData|undefined, scope:StrategyScope,
  outcome:StrategyOutcome, selected:string|null):Matrix {
  const current=data?.[scope];
  if(view==="engine") {
    const rows=[3,2,1,0].map(draw=>({label:shareBands[draw]!,cells:shareBands.map((band,action)=>{
      const key=action+"/"+draw;
      return {key,label:band+" action crew, "+shareBands[draw]+" draw crew",sample:current?.engine[outcome][key]};
    })}));
    const key=selected && rows.some(row=>row.cells.some(cell=>cell.key===selected)) ? selected : defaultEngineCell(current,outcome);
    const [action,draw]=key.split("/").map(Number);
    return {columns:shareBands,rows,selection:key,heading:"Actions "+shareBands[action!] +" · Draw "+shareBands[draw!],
      unit:outcome==="game"?"player finishes":"mission attempts",
      detail:{yours:data?.yours.engine[outcome][key],global:data?.global.engine[outcome][key]},contracts:[]};
  }
  const rows=gapResources.map(resource=>({label:resource.label,cells:partySizes.map(party=>({
    key:party+"/"+resource.key,label:party+"-player party, one "+resource.label+" short",sample:gapCell(current,party,resource.key).sample,
  }))}));
  const fallback=defaultGapCell(current);
  const key=selected && rows.some(row=>row.cells.some(cell=>cell.key===selected)) ? selected : fallback.party+"/"+fallback.resource;
  const [sizeText,resourceKey]=key.split("/");
  const party=Number(sizeText), resource=gapResources.find(r=>r.key===resourceKey)!;
  const yours=gapCell(data?.yours,party,resource.key), global=gapCell(data?.global,party,resource.key);
  return {columns:partySizes.map(String),rows,selection:key,heading:party+"-player party · One "+resource.label+" short",
    unit:"measured failures",detail:{yours:yours.sample,global:global.sample},contracts:(scope==="yours"?yours:global).contracts};
}
