import {flightCardById} from "./flightCardExplorer.ts";
import {flightCardArtForId} from "./flightCardArt.ts";
import type {AnalyticsRpcClient} from "./internal.ts";

// A player's deck before each recorded mission of one of the viewer's own games.

type RawStop = {seat:number;reason:string;left:number|null;playable:number|null};
type RawMission = {turn:number;card:string;name:string|null;outcome:string;leader:number;contest:boolean;crew:number[];chartTurn:number|null;
  decks:(number|null)[][]|null;stops:RawStop[];short:[string,number][]|null};
type RawChange = {turn:number;seat:number;card:string;name:string|null;kind:"bought"|"gained"|"removed"};
export type DeckTimeline = {gameId:string;size:number;through:number;ai:boolean;measured:boolean;you:number|null;
  seats:{seat:number;name:string;won:boolean}[];missions:RawMission[];changes:RawChange[]};
export async function getDeckTimeline(client:AnalyticsRpcClient,gameId:string):Promise<DeckTimeline|null> {
  const {data,error}=await client.rpc<DeckTimeline>("get_my_deck_timeline",{p_game:gameId});
  if(error) throw new Error(error.message || "The deck timeline could not be loaded.");
  return data && Array.isArray(data.missions) ? data : null;
}

export const timelineBands = [
  {key:"none",label:"0",color:"#5c7fb8"},{key:"one",label:"1",color:"#7dd3c8"},{key:"two",label:"2+",color:"#e9f7b9"},{key:"variable",label:"Variable",color:"#f59e0b"},
] as const;
export const timelineCharts = [
  {key:"actions",title:"Crew by actions granted",unit:"action"},{key:"draws",title:"Crew by cards drawn",unit:"card"},
] as const;
export type TimelineChart = typeof timelineCharts[number]["key"];
export const timelineCaption = "The deck each player held just before the mission. Bars show crew as a share of the whole deck, and both charts share one scale. Select a mission for its result.";
export type TimelineBand = {key:typeof timelineBands[number]["key"];label:string;color:string;count:number;share:number};
export type TimelineEvent = {key:string;turn:number;name:string;art:string|null;mark:"B"|"I"|"G"|"R";text:string};
export type TimelineMission = {
  key:string;turn:number;name:string;art:string|null;won:boolean;role:string;aboard:boolean;chartTurn:number|null;
  deck:number|null;actions:TimelineBand[];draws:TimelineBand[];other:number;events:TimelineEvent[];
  stop:string;shortfall:string;note:string|null;
};
export const eventMarks = [{mark:"B",label:"Bought a card"},{mark:"I",label:"Installed a ship part"},{mark:"G",label:"Gained free"},{mark:"R",label:"Removed or replaced"}] as const;

const cardsText=(n:number)=>n+" playable "+(n===1?"card":"cards");
function stopText(stop:RawStop|undefined,aboard:boolean,measured:boolean) {
  if(!aboard) return "Not on this mission.";
  if(!measured) return "Stopping reasons were not recorded for this game.";
  if(!stop) return "No early stop was recorded for this player.";
  const left=stop.left===null ? "" : " with "+stop.left+" "+(stop.left===1?"action":"actions")+" left";
  switch(stop.reason) {
    case "actions": return "Ran out of actions"+(stop.playable ? ", with "+cardsText(stop.playable)+" still in hand." : ".");
    case "hand": return "Had no playable card in hand"+left+".";
    case "both": return "Had no actions left and no playable card in hand.";
    case "passed": return "Chose to stop"+left+(stop.playable ? " and "+cardsText(stop.playable)+" in hand." : ".");
    default: return "Stopped for another recorded reason.";
  }
}
const resources:Record<string,string> = {shield:"Shield",reactor:"Reactor",thruster:"Thruster",damage:"Damage",crew:"Crew"};
function shortText(mission:RawMission,measured:boolean) {
  if(mission.outcome==="success") return "None. The party met every requirement.";
  const gaps=(mission.short ?? []).filter(([,n])=>n>0);
  if(gaps.length) return "Short "+gaps.map(([key,n])=>n+" "+(resources[key] ?? key)).join(", ")+".";
  return measured ? "The final shortfall was not recorded for this mission." : "Final shortfalls were not recorded for this game.";
}
function changeEvent(change:RawChange,index:number):TimelineEvent {
  const part=change.card.startsWith("p-"),name=flightCardById.get(change.card)?.name ?? change.name ?? change.card;
  const [mark,verb]=change.kind==="removed" ? ["R",part?"Removed or replaced":"Removed"] as const : part ? ["I","Installed"] as const : change.kind==="gained" ? ["G","Gained"] as const : ["B","Bought"] as const;
  return {key:change.turn+"/"+index,turn:change.turn,name,art:flightCardArtForId(change.card),mark,text:"Turn "+change.turn+" · "+verb+" "+name};
}
/** One entry per mission for this seat. Changes sit with the first mission whose deck could include them. */
export function timelineMissions(data:DeckTimeline,seat:number):TimelineMission[] {
  const events=data.changes.map((change,index)=>({change,event:changeEvent(change,index)})).filter(x=>x.change.seat===seat).map(x=>x.event);
  let previous=0;
  return data.missions.map((mission,index)=>{
    const deck=(mission.decks ?? []).find(d=>d[0]===seat),size=deck?.[1] || null;
    const bands=(from:number):TimelineBand[]=>timelineBands.map((band,i)=>{
      const count=deck?.[from+i] ?? 0;
      return {...band,count,share:size ? count/size : 0};
    });
    const aboard=mission.crew.includes(seat),won=mission.outcome==="success",from=previous;
    previous=Math.max(previous,mission.turn);
    const stop=mission.stops.filter(s=>s.seat===seat).at(-1);
    const spent=stop && (stop.reason==="actions" || stop.reason==="both");
    return {
      key:mission.turn+"/"+index,turn:mission.turn,name:mission.name ?? flightCardById.get(mission.card)?.name ?? mission.card,art:flightCardArtForId(mission.card),won,aboard,
      role:(!aboard ? "Not on this mission" : mission.leader!==seat ? "Helper" : mission.crew.length===1 ? "Solo leader" : "Allied leader")+(mission.contest?" · Contest":""),
      chartTurn:mission.chartTurn,deck:size,actions:bands(2),draws:bands(6),other:deck?.[10] ?? 0,
      // A change on turn N reaches the deck used on turn N+1.
      events:events.filter(event=>event.turn>=from && event.turn<mission.turn),
      stop:stopText(stop,aboard,data.measured),shortfall:shortText(mission,data.measured),
      note:won && aboard && spent && mission.crew.length>1 ? "This player ran out of actions, and a teammate still completed the mission." : null,
    };
  });
}
/** Changes after the last mission, which no charted deck includes. */
export function timelineLateEvents(data:DeckTimeline,seat:number) {
  const last=Math.max(0,...data.missions.map(m=>m.turn));
  return data.changes.map((change,index)=>({seat:change.seat,event:changeEvent(change,index)})).filter(x=>x.seat===seat && x.event.turn>=last).map(x=>x.event);
}
/** Top of the shared share scale, from every player, so changing player never rescales the chart. */
export function timelineScale(data:DeckTimeline) {
  let top=0;
  for(const mission of data.missions) for(const d of mission.decks ?? []) {
    const size=d[1] ?? 0;
    if(size) for(const from of [2,6]) top=Math.max(top,[0,1,2,3].reduce((n,i)=>n+(d[from+i] ?? 0),0)/size);
  }
  return Math.max(0.2,Math.ceil(top*10-1e-9)/10);
}
export function shareText(share:number) { return (100*share).toLocaleString("en-US",{maximumFractionDigits:1})+"%"; }
export function bandText(band:TimelineBand,unit:string) {
  const label=band.key==="variable" ? "Variable "+unit+"s" : band.label+" "+unit+(band.key==="one"?"":"s");
  return label+" · "+band.count+" "+(band.count===1?"card":"cards")+" · "+shareText(band.share)+" of deck";
}
export function missionLabel(mission:TimelineMission) {
  return "Turn "+mission.turn+", "+mission.name+", "+(mission.won?"succeeded":"failed")+", "+mission.role+(mission.deck ? ", "+mission.deck+"-card deck" : ", deck not recorded");
}
export function defaultTimelineMission(missions:TimelineMission[],turn?:number) {
  return (missions.find(m=>m.turn===turn) ?? missions.filter(m=>m.aboard).at(-1) ?? missions.at(-1))?.key ?? null;
}
