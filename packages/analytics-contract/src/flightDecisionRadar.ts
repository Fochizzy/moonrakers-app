import type {AnalyticsRpcClient} from "./internal.ts";

export const decisionAxes = [
  {id:"hand",short:"Hand limited",label:"Hand-limited stops",stat:"turnStops",unit:"stops",meaning:"Unfinished stops with actions left and no playable hand card."},
  {id:"actions",short:"Actions out",label:"Action-limited stops",stat:"turnStops",unit:"stops",meaning:"Unfinished stops with no actions and a hand card playable with one more action."},
  {id:"short",short:"One unit",label:"Failures within one unit",stat:"missionShortfalls",unit:"failures",meaning:"Failed flights one unit from meeting every final contract requirement."},
  {id:"drawn",short:"Draws used",label:"Drawn cards played",stat:"cardEffects",unit:"draws",meaning:"Cards drawn by measured crew or ship parts that their owner played on the same mission."},
  {id:"refill",short:"Refills kept",label:"Refills claimed by trader",stat:"armoryRefills",unit:"identified refills",meaning:"Identified Armory replacements eventually claimed by the player who made the trade-out."},
  {id:"copies",short:"2+ copies",label:"Decks with repeat upgrades",stat:"upgradeCopies",unit:"midgame decks",meaning:"Upgrade-enabled midgame decks with at least two copies of the same advanced card."},
] as const;
export type DecisionAxis = typeof decisionAxes[number]["id"];
export type RadarSamples = Partial<Record<DecisionAxis,[number,number,number]>>;
export type DecisionRadarData = {yours:RadarSamples;global:RadarSamples};
export const radarScopes=["yours","global"] as const;
export const radarScopeNames={yours:"Yours",global:"Global"};
export async function getDecisionRadar(client:AnalyticsRpcClient,size:number|null) {
  const {data,error}=await client.rpc<DecisionRadarData>("get_flight_decision_radar",{p_size:size});
  if (error || !data?.yours || !data?.global) throw new Error(error?.message || "Flight radar could not be loaded.");
  return data;
}
export type RadarGame = {id:string;playedAt:string;size:number};
export type RadarGameData = {games:RadarGame[];selectedId:string|null;samples:RadarSamples};

export async function getRadarGame(client:AnalyticsRpcClient,size:number|null,gameId:string|null) {
  const {data,error}=await client.rpc<RadarGameData>("get_my_flight_radar_game",{p_size:size,p_game:gameId});
  if(error || !data || !Array.isArray(data.games) || !data.samples) throw new Error(error?.message || "The game overlay could not be loaded.");
  return data;
}

export function radarGameLabel(game:RadarGame) {
  const date=new Date(game.playedAt);
  const when=Number.isFinite(date.getTime()) ? date.toLocaleString("en-US",{
    month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZone:"UTC",timeZoneName:"short",
  }) : "Saved game";
  return when+" · "+game.size+" players";
}

type RadarLayer = {key:"yours"|"global"|"game";label:string;samples:RadarSamples};
export function radarLayers(data:DecisionRadarData,game:RadarGameData|null|undefined,visible:boolean):RadarLayer[] {
  const layers:RadarLayer[]=radarScopes.map(key=>({key,label:radarScopeNames[key],samples:data[key]}));
  if(visible && game?.selectedId) layers.push({key:"game",label:"This game",samples:game.samples});
  return layers;
}

export function radarOverlayNotice(game:RadarGameData|null|undefined,requested:boolean) {
  if(!game) return null;
  if(!game.selectedId) return requested ? "This game is unavailable at the selected table size." : "You have no eligible recorded games at this table size.";
  if(!decisionAxes.some(axis=>radarFraction(game.samples[axis.id])!==null)) return "This game has no measured radar spokes.";
  return null;
}

export function radarFraction(sample?:[number,number,number]) {
  if (!sample || sample[1]<=0 || sample[0]<0 || sample[0]>sample[1]) return null;
  return sample[0]/sample[1];
}
export function radarReading(sample?:[number,number,number]) {
  const value=radarFraction(sample);
  return value===null?"No sample":Math.round(value*1000)/10+"%";
}
export function radarDenominator(sample:[number,number,number]|undefined,unit:string) {
  if (!sample || radarFraction(sample)===null) return "No observations";
  return sample[0]+" of "+sample[1]+" "+(sample[1]===1?unit.replace(/s$/,""):unit)+" · "+sample[2]+(sample[2]===1?" game":" games");
}
export function radarPosition(i:number,fraction:number) {
  const angle=-Math.PI/2+i*Math.PI/3;
  return {x:160+78*fraction*Math.cos(angle),y:105+78*fraction*Math.sin(angle)};
}
export function radarDiamond(p:{x:number;y:number}) {
  return [[p.x,p.y-7],[p.x+7,p.y],[p.x,p.y+7],[p.x-7,p.y]].map(pair=>pair.join(",")).join(" ");
}
function xy(p:{x:number;y:number}) { return p.x.toFixed(2)+" "+p.y.toFixed(2); }
export function decisionRadarDrawing(samples:RadarSamples) {
  const points=decisionAxes.map((axis,i)=>{
    const rate=radarFraction(samples[axis.id]);
    return rate===null?null:radarPosition(i,rate);
  });
  const lines=points.flatMap((p,i)=>{
    const next=points[(i+1)%points.length];
    return p&&next?["M"+xy(p)+"L"+xy(next)]:[];
  }).join(" ");
  return {points,lines};
}
export function radarRing(radius:number) {
  return decisionAxes.map((_,i)=>xy(radarPosition(i,radius))).join(" ");
}
