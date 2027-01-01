import {buildContracts,buildCrew,buildParts,startingDeck,type CrewPlay,type NeedKind,type PartAbility,type PartUse} from "./buildCards.ts";

// Flies a build against every printed contract, alone and with dealt hands.
// The same build always gives the same result: the shuffles are seeded.

/** Cards added to the starting ship. `picks` is the card chosen for each Soreila part that adds any card. */
export type Build = {crew:string[];parts:string[];picks?:Record<string,string>;
  /** Cards added or removed after that: upgrades bought, a Miss trashed, a card swapped for Dark Matter. */
  changes?:Record<string,number>;
  /** Exact action cards, when a saved game recorded them. Replaces the starting deck, what parts add, and changes. */
  deck?:Record<string,number>};
export const needKinds:NeedKind[]=["reactor","thruster","shield","damage","crew"];
type Play = CrewPlay & {crew?:boolean;family?:NeedKind;damage1?:boolean};
const actionPlays:Record<string,Play> = {
  reactor:{act:2,fill:{reactor:1}},reactorPlus:{act:2,cards:1,fill:{reactor:1}},reactorX:{act:3,fill:{reactor:1}},
  thruster:{cards:2,fill:{thruster:1}},thrusterPlus:{act:1,cards:2,fill:{thruster:1}},thrusterX:{cards:3,fill:{thruster:1}},
  shield:{block:1,fill:{shield:1}},shieldPlus:{act:1,block:1,fill:{shield:1}},shieldX:{block:2,fill:{shield:1}},
  damage1:{fill:{damage:1}},damage2:{fill:{damage:2}},damage3:{fill:{damage:3}},damagePlus:{act:1,fill:{damage:2}},
};
for(const [kind,play] of Object.entries(actionPlays)) play.family=kind.replace(/(Plus|X|\d)$/,"") as NeedKind;
actionPlays.damage1!.damage1=true;
/** Damage + is a Damage 2 for every card that asks for one. */
export function cardMatches(card:string,from:string) {
  return from==="any" || card===from || (from==="damage2" && card==="damagePlus") || (from==="crew" ? card.startsWith("w-") : actionPlays[card]?.family===from);
}
/** An upgraded card keeps its basic type. Only the Replicator asks for two exact copies. */
const baseType=(card:string)=>card==="damagePlus" ? "damage2" : card.replace(/(Plus|X)$/,"");
export const actionCardNames:Record<string,string> = {reactor:"Reactor",thruster:"Thruster",shield:"Shield",damage1:"Damage 1",damage2:"Damage 2",damage3:"Damage 3",miss:"Miss",
  reactorPlus:"Reactor +",reactorX:"Reactor ×",thrusterPlus:"Thruster +",thrusterX:"Thruster ×",shieldPlus:"Shield +",shieldX:"Shield ×",damagePlus:"Damage +",darkMatter:"Dark Matter"};

/** Every card in the deck, with crew by card ID. */
export function buildDeck(build:Build):Record<string,number> {
  const deck:Record<string,number>={...(build.deck ?? startingDeck)};
  const add=(kind:string)=>{deck[kind]=(deck[kind] ?? 0)+1;};
  if(!build.deck) {
    for(const id of build.parts) for(const kind of buildParts[id]?.adds ?? []) add(kind==="any" ? build.picks?.[id] ?? "reactor" : kind);
    for(const [kind,n] of Object.entries(build.changes ?? {})) deck[kind]=Math.max(0,(deck[kind] ?? 0)+n);
  }
  for(const id of build.crew) add(id);
  return deck;
}

export type FlightMeasures = {
  deck:number; crew:number;
  /** Share of each contract's needs this build fills alone. */
  carried:number; won:number; prestige:number;
  /** Share of flights that stopped with a useful card in hand but no action, and with actions but nothing useful. */
  noActions:number; noCards:number;
  /** Share of each need filled when a contract asked for it. */
  needs:Record<NeedKind,number>;
  /** Hazards left after blocking, per flight. */
  hazards:number;
  /** The same readings on Soreila's own contracts, and on the one that opens it. */
  soreila:number; soreilaWon:number; opens:number;
};
const runs=3,dieFaces=[0,0,1,1,2,2];

function seeded(seed:number) {
  let t=seed;
  return ()=>{t=(t+0x6d2b79f5)|0;let x=Math.imul(t^(t>>>15),1|t);x=(x+Math.imul(x^(x>>>7),61|x))^x;return ((x^(x>>>14))>>>0)/4294967296;};
}
function abilities(parts:string[]) {
  const sum:Record<string,number>={},reduce=[0,0,0,0,0],missing:{kind:string;cards:number}[]=[],holding:{kind:string;cards:number}[]=[],uses:PartUse[]=[];
  for(const id of parts) for(const [key,value] of Object.entries((buildParts[id]?.ability ?? {}) as PartAbility)) {
    if(key==="reduce") for(const [need,n] of Object.entries(value as object)) reduce[needKinds.indexOf(need as NeedKind)]!+=n as number;
    else if(key==="missing") missing.push(value as {kind:string;cards:number});
    else if(key==="holding") holding.push(value as {kind:string;cards:number});
    else if(key==="uses") uses.push(...(value as PartUse[]));
    else if(key!=="swaps") sum[key]=(sum[key] ?? 0)+(value as number);
  }
  return {sum,reduce,missing,holding,uses};
}
type Contract = (typeof buildContracts)[number];
type Result = {asked:number[];filled:number[];total:number;done:number;won:boolean;stop:"actions"|"cards"|null;hazards:number};

function fly(cards:string[],ship:ReturnType<typeof abilities>,contract:Contract,random:()=>number):Result {
  const {sum,reduce,missing,holding,uses}=ship,has=(key:string)=>sum[key] ?? 0;
  const draw=[...cards],hand:string[]=[];
  const deal=(n:number)=>{while(n-->0 && draw.length) {const at=Math.floor(random()*draw.length);hand.push(draw[at]!);draw[at]=draw.at(-1)!;draw.pop();}};
  const asked=contract[0],left=asked.map((n,i)=>Math.max(0,n-reduce[i]!));
  let flex=contract[1],actions=1+has("startAct"),firstReactor=true,reactors=0,firstShield=true,firstDamage=true,freeDamage1=has("freeDamage1")>0;
  // The Rail Gun's discount lasts until the first Shield. Shield + and Shield × are still Shields.
  const railed=Math.min(left[3]!,has("railGun"));
  left[3]!-=railed;
  const freeFamilies=new Set<string>(),remaining=uses.map(use=>use[3] || Infinity);
  // Hazard dice are rolled at launch, so the player knows how many there are to stop.
  const roll=()=>dieFaces[Math.floor(random()*6)]!;
  let hazards=0;
  for(let i=Math.max(0,contract[2]+has("diceMore")-has("diceLess"));i>0;i--) hazards+=roll();
  deal(5+has("handLimit"));
  for(const {kind,cards:n} of missing) if(!hand.some(card=>actionPlays[card]?.family===kind)) deal(n);
  for(const {kind,cards:n} of holding) if(hand.includes(kind)) deal(n);
  deal(has("leadCards"));
  const plays=(card:string):Play[]=>{
    if(!card.startsWith("w-")) return actionPlays[card] ? [actionPlays[card]!] : [];
    const crew=buildCrew[card];
    if(!crew) return [{crew:true}];
    const asDamage:CrewPlay[]=has("crewAsDamage") && crew.cost ? [{fill:{damage:crew.cost}}] : [];
    // However it is played, a crew card always fills 1 Crew as well.
    return [...asDamage,...(crew.roll ? [crew.roll[dieFaces[Math.floor(random()*6)]!]!] : crew.modes!.length ? crew.modes! : [{}])].map(play=>({...play,crew:true,...(play.as ? {family:play.as as NeedKind} : {})}));
  };
  const options=new Map<string,Play[]>();
  const fills=(play:Play)=>{
    let useful=0,spare=0;
    needKinds.forEach((kind,i)=>{
      const n=(play.fill?.[kind] ?? 0)+(kind==="crew" && play.crew ? 1 : 0),used=Math.min(n,left[i]!);
      useful+=used;spare+=n-used;
    });
    const room=left.reduce((a,b)=>a+b,0)-useful;
    useful+=Math.min(play.any ?? 0,Math.max(0,room));
    return useful+Math.min(spare,flex);
  };
  const cost=(play:Play)=>{
    const family=play.family;
    return family && freeFamilies.has(family) || play.damage1 && freeDamage1 || family==="reactor" && has("freeReactor") || family==="shield" && firstShield && has("firstShieldFree") || family==="damage" && firstDamage && has("firstDamageFree") ? 0 : 1;
  };
  const apply=(play:Play,spent:number)=>{
    const family=play.family;
    actions+=(play.act ?? 0)-spent;
    if(play.damage1) freeDamage1=false;
    if(play.free) freeFamilies.add(play.free);
    let bonus=0;
    if(family==="reactor") {if(firstReactor) actions+=has("firstReactorAct");firstReactor=false;if(++reactors===2) left[3]=Math.max(0,left[3]!-has("phaseCore"));}
    if(family==="shield") {
      if(firstShield) {if(has("firstShieldDouble")) bonus=1;left[3]!+=railed;}
      firstShield=false;left[3]=Math.max(0,left[3]!-has("shieldDamage")*(1+bonus));actions+=has("siphonEach") && hazards>0 ? 1 : 0;
    }
    let cards=play.cards ?? 0;
    if(family==="thruster") cards+=has("thrusterMore");
    if(family==="damage") {if(firstDamage) cards+=has("firstDamageDraw");firstDamage=false;}
    needKinds.forEach((kind,i)=>{
      const n=(play.fill?.[kind] ?? 0)+(kind==="crew" && play.crew ? 1 : 0)+(kind===family ? bonus : 0),used=Math.min(n,left[i]!);
      left[i]!-=used;flex-=Math.min(flex,n-used);
    });
    for(let n=play.any ?? 0;n>0;n--) {const top=left.indexOf(Math.max(...left));if(left[top]!>0) left[top]!--;else if(flex>0) flex--;}
    hazards=Math.max(0,hazards-(play.block ?? 0)-bonus);
    for(let i=play.hazard ?? 0;i>0;i--) hazards+=roll();
    if(cards>0) deal(cards);
    if(play.miss) hand.push("miss");
    if(play.take && play.take[0]==="any") drop(worst(Array<string>(play.take[1]).fill("any"),-1) ?? []);
  };
  /** How much a card in hand still helps this flight. A Miss or idle Dark Matter is worth nothing. */
  const worth=(card:string)=>{
    const list=optionsFor(card);
    return list.length ? 6+Math.max(...list.map(play=>fills(play)*10+(play.act ?? 0)*8+(play.cards ?? 0)*6)) : 0;
  };
  /** The least useful cards in hand that fit, by position. */
  const worst=(from:string[],skip:number):number[]|null=>{
    const ranked=hand.map((card,at)=>({card,at,worth:worth(card)})).filter(x=>x.at!==skip).sort((a,b)=>a.worth-b.worth),taken:number[]=[];
    if(from[0]==="same") {
      const pair=ranked.find(x=>ranked.some(y=>y.at!==x.at && y.card===x.card)),other=pair && ranked.find(y=>y.at!==pair.at && y.card===pair.card);
      return pair && other ? [pair.at,other.at] : null;
    }
    for(const kind of from) {
      const next=ranked.find(x=>!taken.includes(x.at) && (kind==="different" ? !taken.some(at=>baseType(hand[at]!)===baseType(x.card)) : cardMatches(x.card,kind)));
      if(!next) {if(kind==="any") break;return null;}
      taken.push(next.at);
    }
    return taken.length ? taken : null;
  };
  const drop=(at:number[])=>{for(const i of [...at].sort((a,b)=>b-a)) hand.splice(i,1);};
  const optionsFor=(card:string)=>{
    let list=options.get(card);
    if(!list) {list=plays(card);options.set(card,list);}
    return list;
  };
  type Choice = {at:number[];play:Play;spend:number;use?:number};
  const open=()=>flex>0 || left.some(n=>n>0);
  const valueOf=(play:Play,spend:number)=>{
    const stops=Math.min(play.block ?? 0,hazards)*8;
    // With every need filled, spare actions go to stopping hazards.
    if(!open()) return actions>=spend ? stops : 0;
    const useful=fills(play),net=(play.act ?? 0)-spend,after=actions+net;
    if(after<0 || actions<spend) return 0;
    const cards=Math.min(play.cards ?? 0,draw.length);
    // More actions only help while there are cards to spend them on. Cards help more with actions to spare.
    const short=actions<=hand.length-1+cards;
    return useful*10+stops+(after>0 ? (net>=0 && (play.act ?? 0)>0 ? short ? 45+Math.min(net,hand.length+cards-actions)*6 : 1 : 0)+cards*(after>hand.length ? 18 : after>1 || net>=0 ? 9 : 5) : 0);
  };
  const pick=()=>{
    let best:Choice|null=null,top=0;
    hand.forEach((card,at)=>{
      for(const play of optionsFor(card)) {
        if(play.take && play.take[0]!=="any" && hand.filter(c=>cardMatches(c,play.take![0])).length<play.take[1]) continue;
        const spend=cost(play),value=valueOf(play,spend);
        if(value>top) {top=value;best={at:[at],play,spend};}
      }
    });
    uses.forEach(([from,price,result],index)=>{
      if(remaining[index]!<=0 || result.thins) return;
      const at=worst(from,-1);
      if(!at || at.length<from.length) return;
      const play:Play=result.as ? actionPlays[result.as]! : result,spend=result.as ? Math.min(price,cost(play)) : price;
      // Giving up two cards for one needs a clearer gain than playing one card another way.
      const loss=at.reduce((n,i)=>n+worth(hand[i]!),0)*(from[0]==="same" ? 1.2 : 0.6),gain=valueOf(play,spend);
      if(gain-loss>top && gain>loss) {top=gain-loss;best={at,play,spend,use:index};}
    });
    return best as Choice|null;
  };
  if(has("freeTop") && draw.length) {
    deal(1);const play=optionsFor(hand.at(-1)!)[0];
    if(play && !play.take) {hand.pop();apply(play,0);}
  }
  for(let steps=0;(open() || hazards>0) && steps<60;steps++) {
    const choice=pick();
    if(!choice) break;
    if(choice.use!==undefined) remaining[choice.use]!--;
    const taken=choice.play.take && choice.play.take[0]!=="any" ? worst(Array<string>(choice.play.take[1]).fill(choice.play.take[0]),choice.at[0]!) ?? [] : [];
    drop([...choice.at,...taken]);apply(choice.play,choice.spend);
  }
  const won=!open(),filled=asked.map((n,i)=>n-Math.min(n,left[i]!)),total=asked.reduce((a,b)=>a+b,0)+contract[1];
  const waiting=!won && hand.some(card=>optionsFor(card).some(play=>fills(play)>0 || (play.cards ?? 0)>0));
  return {asked,filled,total,done:filled.reduce((a,b)=>a+b,0)+contract[1]-flex,won,stop:won ? null : actions<=0 && waiting ? "actions" : actions>0 ? "cards" : null,hazards};
}

export function measureBuild(build:Build):FlightMeasures {
  const deck=buildDeck(build),cards=Object.keys(deck).sort().flatMap(kind=>Array<string>(deck[kind]!).fill(kind)),ship=abilities([...build.parts].sort());
  const sums={home:0,away:0,carried:0,won:0,prestige:0,noActions:0,noCards:0,hazards:0,soreila:0,soreilaWon:0,opens:0,openRuns:0};
  const asked=[0,0,0,0,0],filled=[0,0,0,0,0];
  buildContracts.forEach((contract,index)=>{
    const unlock=contract[6]===1,away=contract[4]===1;
    const times=unlock ? 24 : runs;
    for(let run=0;run<times;run++) {
      const r=fly(cards,ship,contract,seeded(index*1009+run*7919+17)),share=r.total ? r.done/r.total : 1;
      if(unlock) {sums.opens+=share;sums.openRuns++;continue;}
      if(away) {sums.away++;sums.soreila+=share;sums.soreilaWon+=Number(r.won);} else {
        sums.home++;sums.carried+=share;sums.won+=Number(r.won);sums.prestige+=r.won ? contract[3] : 0;sums.hazards+=r.hazards;
        sums.noActions+=Number(r.stop==="actions");sums.noCards+=Number(r.stop==="cards");
      }
      r.asked.forEach((n,i)=>{asked[i]!+=n;filled[i]!+=r.filled[i]!;});
    }
  });
  const home=(n:number)=>n/sums.home;
  return {deck:cards.length,crew:build.crew.length,
    carried:home(sums.carried),won:home(sums.won),prestige:home(sums.prestige),noActions:home(sums.noActions),noCards:home(sums.noCards),hazards:home(sums.hazards),
    needs:Object.fromEntries(needKinds.map((kind,i)=>[kind,filled[i]!/asked[i]!])) as Record<NeedKind,number>,
    soreila:sums.soreila/sums.away,soreilaWon:sums.soreilaWon/sums.away,opens:sums.opens/sums.openRuns};
}
