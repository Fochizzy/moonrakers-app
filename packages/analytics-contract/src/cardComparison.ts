import {rankFlightCards,rankingScopeLabel,rankingStatus,simulationEvidence,
  type RankedCard,type RankingEvidence,type RankingScope,type RankingStage} from "./cardRankings.ts";
import {flightCardById,type FlightCard} from "./flightCardExplorer.ts";
import {cardPayoff,counted,distinctGames,formatShare,formatSigned,type PayoffData} from "./graphInsights.ts";
import {sampleRate} from "./strategyCharts.ts";
import type {CardSimulations} from "./liveCardSimulations.ts";

// Two cards side by side on Card Rankings. Both apps draw this result.

export type CardPair = [string,string];
/** `better` is the column with the stronger result, or null when neither clearly leads. */
export type ComparisonRow = {label:string;values:[string,string];better:0|1|null};
export type CardComparison = {
  cards:[FlightCard,FlightCard];
  about:ComparisonRow[];
  scopes:{scope:RankingScope;label:string;recorded:boolean;rows:ComparisonRow[]}[];
};
export const cardComparisonMethod = "Green marks the stronger result. Results from games are marked only when both cards have at least 8 matched flights in 3 games.";

/** Pressing a chosen card drops it. The list asks for a second card until there are two. */
export function pickCard(picked:string[],id:string):string[] {
  return picked.includes(id) ? picked.filter(p=>p!==id) : [...picked,id].slice(-2);
}
export function pickLabel(picked:string[],id:string) {
  const other=picked.length===1 && picked[0]!==id ? flightCardById.get(picked[0]!) : undefined;
  return picked.includes(id) ? "✓ Chosen to compare" : other ? "Compare with "+other.name : "Compare";
}

const none = "No data";
function higher(a:number|null|undefined,b:number|null|undefined):0|1|null {
  return a==null || b==null || a===b ? null : a>b ? 0 : 1;
}
function row(label:string,values:[string|null,string|null],better:0|1|null=null):ComparisonRow[] {
  return values[0]===null && values[1]===null ? [] : [{label,values:[values[0] ?? none,values[1] ?? none],better}];
}
function both<T,R>(pair:[T,T],read:(item:T)=>R):[R,R] { return [read(pair[0]),read(pair[1])]; }

/** All purchases that reached the first later flight, across the three thirds of the game. */
function firstFlight(data:PayoffData|null|undefined,scope:RankingScope,id:string) {
  const payoff=cardPayoff(data ?? undefined,scope,id);
  if(!payoff) return {};
  const total=(list:({hits:number;total:number}|undefined)[])=>{
    const sum=list.reduce<{hits:number;total:number}>((s,x)=>({hits:s.hits+(x?.hits ?? 0),total:s.total+(x?.total ?? 0)}),{hits:0,total:0});
    return sum.total ? formatShare(sum.hits/sum.total)+" · "+sum.hits+" of "+sum.total : null;
  };
  return payoff.passive ? {installed:total(payoff.stages.map(s=>s.flights))} : {benefit:total(payoff.stages.map(s=>s.points[0]?.sample))};
}

export function compareCards(pair:CardPair,evidence:RankingEvidence|null|undefined,stage:RankingStage="Overall",
  live?:CardSimulations|null,payoff?:PayoffData|null):CardComparison|null {
  const [first,second]=both(pair,id=>flightCardById.get(id));
  if(!first || !second || first===second) return null;
  const cards:[FlightCard,FlightCard]=[first,second],sameKind=first.kind===second.kind;
  const lists={} as Record<RankingScope,[RankedCard,RankedCard]>,sizes={} as Record<FlightCard["kind"],number>;
  for(const scope of ["global","yours"] as const) lists[scope]=both(cards,card=>{
    const list=rankFlightCards(card.kind,evidence?.[scope],stage,live);
    sizes[card.kind]=list.length;
    return list.find(item=>item.card.id===card.id)!;
  });
  const sims=both(cards,card=>simulationEvidence(card.id,stage,live));
  return {
    cards,
    about:[
      ...row("Cost",both(cards,card=>card.cost)),
      ...row("Best time",both(lists.global,item=>item.window)),
      ...row("Simulated wins",both(sims,sim=>sim ? sampleRate({hits:sim.wins,total:sim.holders,games:sim.games})+" · "+counted(sim.games,"games") : null),
        sims[0] && sims[1] && Math.min(sims[0].games,sims[1].games)>=12 ? higher(sims[0].ownerRate-sims[0].peerRate,sims[1].ownerRate-sims[1].peerRate) : null),
      ...row("Simulated rivals’ wins",both(sims,sim=>sim ? formatShare(sim.peerRate) : null)),
    ],
    scopes:(["global","yours"] as const).map(scope=>{
      const items=lists[scope],proven=items.every(item=>rankingStatus(item)==="Matched play");
      const played=(item:RankedCard)=>item.play?.prestige!=null && item.play.matched>0 && item.play.games>0;
      const payoffs=both(cards,card=>firstFlight(payoff,scope,card.id));
      return {scope,label:rankingScopeLabel[scope],
        recorded:items.some(item=>played(item) || !!item.play?.bought || !!item.play?.uses) || payoffs.some(p=>p.benefit || p.installed),
        rows:[
          ...row("Grade",both(items,item=>item.tier+" · "+item.score+"/100"),higher(items[0].score,items[1].score)),
          ...row("Rank",both(items,item=>"#"+item.rank+" of "+sizes[item.card.kind]+" "+(item.card.kind==="Crew"?"crew":"ship parts")),
            sameKind ? higher(-items[0].rank,-items[1].rank) : null),
          ...row("Grade based on",both(items,rankingStatus)),
          ...row("Net prestige per flight",both(items,item=>played(item) ? formatSigned(item.play!.prestige) : null),
            proven ? higher(items[0].play!.prestige,items[1].play!.prestige) : null),
          ...row("Matched flights",both(items,item=>played(item) ? counted(item.play!.matched,"flights")+" · "+distinctGames(item.play!.games) : null)),
          ...row("In the Armory",both(items,item=>item.play?.bought!=null && item.play.traded!=null && item.play.bought+item.play.traded>0
            ? item.play.bought+" bought · "+item.play.traded+" traded out" : null)),
          ...row("Helped by the next flight",both(payoffs,p=>p.benefit ?? null)),
          ...row("Flights won while installed",both(payoffs,p=>p.installed ?? null)),
          ...row("Ability uses",both(items,item=>item.play?.uses ? counted(item.play.uses,"uses") : null)),
        ]};
    }),
  };
}
