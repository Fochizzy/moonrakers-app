import {buildCrew,buildParts} from "./buildCards.ts";
import {actionCardNames,buildDeck,cardMatches,measureBuild,needKinds,type Build} from "./buildFlight.ts";
import {buildQuality,buildReadings,buildSize,cardGrade,sizeGroup} from "./buildReadings.ts";
import {buildChecks,buildGames,buildScales,buildWeights,typicalBuilds} from "./buildBenchmarks.ts";
import {cardTier,type CardTier} from "./cardRankings.ts";
import {flightCardById} from "./flightCardExplorer.ts";
import type {AnalyticsRpcClient} from "./internal.ts";

export const shipLimit=4;
export const changeableCards=["reactor","reactorPlus","reactorX","thruster","thrusterPlus","thrusterX","shield","shieldPlus","shieldX","damage1","damage2","damagePlus","damage3","miss","darkMatter"];
/** What a Soreila part may add: any action card. */
export const choiceCards=changeableCards.filter(kind=>kind!=="miss" && kind!=="darkMatter");
export type BuildRating = {tier:CardTier;score:number;percent:number};
export type BuildProblem = {title:string;text:string};
export type BuildGrade = {
  cards:number;nomad:boolean;
  /** Against builds with as many cards, and against builds at the end of a game. */
  size:BuildRating;finished:BuildRating;
  problems:BuildProblem[];strengths:string[];ideas:string[];
  facts:{label:string;value:string;typical:string}[];
  soreila:string[]|null;deck:{card:string;count:number}[];
};

// Percent of builds beaten, and the score it earns on the card tier scale.
const scoreSteps:[number,number][]=[[0,30],[10,42],[25,50],[45,60],[65,70],[82,80],[95,90],[100,100]];
function rating(value:number,scale:number[]):BuildRating {
  let at=0;
  while(at<scale.length && value>=scale[at]!) at++;
  const low=scale[at-1],high=scale[at];
  const percent=at===0 ? 0 : at===scale.length ? 100 : 5*(at-1+(high!>low! ? (value-low!)/(high!-low!) : 0));
  const step=Math.max(1,scoreSteps.findIndex(([p])=>p>=percent)),[p0,s0]=scoreSteps[step-1]!,[p1,s1]=scoreSteps[step]!;
  const score=Math.round((s0+(percent-p0)/(p1-p0)*(s1-s0))*10)/10;
  return {tier:cardTier(score),score,percent:Math.round(Math.min(99,Math.max(1,percent)))};
}
function strength(build:Build,nomad:boolean,m=measureBuild(build)) {
  return buildReadings(m,buildQuality(build),nomad).reduce((n,v,i)=>n+v*buildWeights[i]!,0);
}
const percentText=(n:number)=>Math.round(n*100)+"%";
const listText=(items:string[])=>items.length<2 ? items.join("") : items.slice(0,-1).join(", ")+" and "+items.at(-1);
const name=(id:string)=>flightCardById.get(id)?.name ?? actionCardNames[id] ?? id;
const many=(n:number,one:string,more=one+"s")=>n+" "+(n===1 ? one : more);
const needNames={reactor:"Reactor",thruster:"Thruster",shield:"Shield",damage:"Damage",crew:"Crew"} as const;

/** Cards in the build that put a Miss or Dark Matter to work. */
function helpers(build:Build,kind:"miss"|"darkMatter") {
  const parts=build.parts.filter(id=>{
    const ability=buildParts[id]?.ability;
    return ability?.holding?.kind===kind || ability?.uses?.some(([from])=>from.some(x=>x===kind || (kind==="miss" && ["any","different","same"].includes(x))));
  });
  // The Lattice pays credits for each Dark Matter played.
  if(kind==="darkMatter" && build.parts.includes("p-dm-the-lattice") && !parts.includes("p-dm-the-lattice")) parts.push("p-dm-the-lattice");
  const crew=build.crew.filter(id=>[...(buildCrew[id]?.modes ?? []),...(buildCrew[id]?.roll ?? [])].some(play=>play.take && (play.take[0]===kind || (kind==="miss" && play.take[0]==="any"))));
  return [...parts,...crew];
}
/** The build with a few action cards swapped, whichever way its deck was given. */
function withCards(build:Build,change:Record<string,number>):Build {
  const source=build.deck ?? build.changes ?? {},next={...source};
  for(const [kind,n] of Object.entries(change)) next[kind]=(next[kind] ?? 0)+n;
  return build.deck ? {...build,deck:next} : {...build,changes:next};
}

export function gradeBuild(build:Build,nomad=false,details=true):BuildGrade {
  const m=measureBuild(build),scale=buildScales[nomad ? "nomad" : "base"],usual=typicalBuilds[nomad ? "nomad" : "base"],cards=buildSize(build);
  const value=strength(build,nomad,m),deck=buildDeck(build),peers=scale.sizes[sizeGroup(cards)] ?? scale.finished;
  const grade:BuildGrade={cards,nomad,size:rating(value,peers),finished:rating(value,scale.finished),problems:[],strengths:[],ideas:[],facts:[],soreila:null,
    deck:Object.entries(deck).filter(([card,n])=>n>0 && !card.startsWith("w-")).map(([card,count])=>({card,count})).sort((a,b)=>changeableCards.indexOf(a.card)-changeableCards.indexOf(b.card))};
  if(!details) return grade;
  const fact=(label:string,key:string,got:number,show:(n:number)=>string)=>grade.facts.push({label,value:show(got),typical:show(usual[key]![1])});
  fact("Share of a contract it fills alone","carried",m.carried,percentText);
  for(const kind of needKinds) fact(needNames[kind]+" needs filled",kind,m.needs[kind],percentText);
  fact("Hazards left per contract","hazards",m.hazards,n=>n.toFixed(1));

  const sum=(pick:(card:string)=>boolean)=>Object.entries(deck).reduce((n,[card,count])=>n+(pick(card) ? count : 0),0);
  const reactors=sum(c=>cardMatches(c,"reactor")),thrusters=sum(c=>cardMatches(c,"thruster")),shields=sum(c=>cardMatches(c,"shield"));
  const problem=(title:string,text:string)=>grade.problems.push({title,text});
  // Cards nothing in the build can use.
  for(const kind of ["miss","darkMatter"] as const) {
    const count=deck[kind] ?? 0,using=helpers(build,kind),label=kind==="miss" ? many(count,"Miss","Misses") : count+" Dark Matter";
    if(!count) continue;
    const without=measureBuild(withCards(build,{[kind]:-count})),cost=without.carried-m.carried;
    if(!using.length) {
      const from=build.parts.filter(id=>buildParts[id]!.adds.includes(kind)).map(name);
      if(count>1 || kind==="darkMatter") problem(label+" with no use",(count/m.deck>=0.1 ? "About "+percentText(count/m.deck)+" of your draws do nothing. " : "")
        +(from.length && !build.deck ? listText(from)+" "+(from.length===1 ? "adds" : "add")+" "+(kind==="miss" ? "Misses" : "Dark Matter")+" for good. " : "")
        +(kind==="miss" ? "Trash them, or add a card that spends them, such as SOS, The Tributor or The Conductor." : "Dark Matter needs a part or crew that plays it, such as Prism Canister, Pod Coils or Vila Noir."));
    } else if(cost>=0.03 && count>1) problem(label+" that "+(kind==="miss" ? "crowd" : "crowds")+" the deck",listText(using.map(name))+" can use "+(kind==="miss" ? "them" : "it")+", but not fast enough. Without "+(count===1 ? "it" : "them")+" the build would fill "+percentText(without.carried)+" of a contract alone instead of "+percentText(m.carried)+".");
    else if(cost<0) grade.strengths.push(label+(count===1 || kind==="darkMatter" ? " that works: " : " that work: ")+listText(using.map(name))+" "+(using.length===1 ? "puts" : "put")+" "+(kind==="miss" ? "them" : "it")+" to use.");
  }
  const swappers=build.parts.filter(id=>buildParts[id]!.ability?.swaps),dark=deck.darkMatter ?? 0;
  if(swappers.length && dark<3) problem("Too little Dark Matter",listText(swappers.map(name))+" only "+(swappers.length===1 ? "works" : "work")+" when Dark Matter shows up, and the deck has "+dark+". Swap more cards for it, or you will seldom draw it.");
  // Parts that let one card stand in for several. Compare with the same deck without the ability.
  const fixed=Object.fromEntries(Object.entries(deck).filter(([card])=>!card.startsWith("w-")));
  for(const id of build.parts) {
    const uses=(buildParts[id]!.ability?.uses ?? []).filter(([,,result])=>result.as);
    if(uses.length<2) continue;
    const from=uses[0]![0],pair=from[0]==="same",what=pair ? "two matching cards" : "a "+name(from[0]!);
    const without=measureBuild({crew:build.crew,parts:build.parts.filter(x=>x!==id),deck:fixed}).carried,gain=m.carried-without;
    const wild=what+" into "+listText(uses.map(([,,result])=>actionCardNames[result.as!]!)).replace(/ and /," or ");
    if(gain>=0.02) grade.strengths.push("Flexible: "+name(id)+" turns "+wild+", whichever the contract needs"+(uses.some(([,,x])=>x.as==="thruster") && uses.some(([,,x])=>x.as==="shield") ? ": more draw on one, hazard protection on the next" : "")+". That lifts what you fill alone from "+percentText(without)+" to "+percentText(m.carried)+".");
    else problem("Little for "+name(id)+" to work with",name(id)+" turns "+wild+", but this deck "+(pair ? "seldom has two spare matching cards in hand" : "has only "+many(sum(card=>cardMatches(card,from[0]!)),name(from[0]!),from[0]==="miss" ? "Misses" : name(from[0]!)+" cards"))+". More of them would make it a wild card.");
  }
  // Actions against cards.
  if(m.noActions>Math.max(0.15,usual.noActions![2])) problem("More cards than actions","On "+percentText(m.noActions)+" of contracts you would stop with useful cards in hand and no action left. "
    +(thrusters>=reactors ? "You have "+many(thrusters,"Thruster")+" but only "+many(reactors,"Reactor")+". Thrusters draw cards; Reactors give the actions to play them." : "Add Reactors or crew that give actions."));
  if(m.noCards>usual.noCards![2]) problem("More actions than cards","On "+percentText(m.noCards)+" of contracts you would still have actions but nothing useful to play. "
    +(reactors>thrusters+1 ? "You have "+many(reactors,"Reactor")+" and "+many(thrusters,"Thruster")+". Add Thrusters or crew that draw." : "Add cards that draw, or cards that fill the needs marked below."));
  // Needs it can rarely fill.
  const weak=needKinds.filter(kind=>m.needs[kind]<usual[kind]![0]).sort((a,b)=>m.needs[a]/usual[a]![1]-m.needs[b]/usual[b]![1]).slice(0,3);
  const strong=needKinds.filter(kind=>m.needs[kind]>=usual[kind]![2]);
  if(weak.length) problem("Weak at "+listText(weak.map(kind=>needNames[kind])),listText(weak.map(kind=>needNames[kind]+" "+percentText(m.needs[kind])))+" of what contracts ask for. Most finished builds reach "+listText(weak.map(kind=>percentText(usual[kind]![1])))+". You would need an ally for those contracts.");
  if(strong.length) grade.strengths.push("Strong at "+listText(strong.map(kind=>needNames[kind]))+" needs.");
  if(m.hazards>usual.hazards![2] && m.hazards>1) problem("Open to hazards","About "+m.hazards.toFixed(1)+" hazards get through on each contract, and each one can cost prestige. "+(shields<3 ? "You have "+many(shields,"Shield")+"." : "Your Shields seldom arrive in time."));
  else if(m.hazards<usual.hazards![0]) grade.strengths.push("Stops more hazards than most builds.");
  if(m.carried>=usual.carried![2]) grade.strengths.push("Fills more of each contract alone than most finished builds.");

  if(nomad) {
    const proto=build.parts.filter(id=>id.startsWith("p-no-")),crew=build.crew.length,filling=m.opens;
    grade.soreila=[
      "Opening it: Anomaly Detected asks for 4 Crew, 3 Reactor and 3 Thruster. This build fills "+percentText(filling)+" of that alone, with "+many(crew,"crew member")+" in the deck. "
        +(filling>=usual.opens![2] ? "That is better than most." : filling<usual.opens![0] ? crew<4 ? "More crew would help most. Otherwise bring allies with crew." : "Bring an ally." : "An ally can cover the rest."),
      "Once it is open: its contracts pay about 3 prestige each, against about 2 elsewhere, but ask for more. This build fills "+percentText(m.soreila)+" of one alone; a typical finished build fills "+percentText(usual.soreila![1])+".",
      proto.length ? "Soreila ship parts: "+listText(proto.map(id=>name(id)+" ("+cardTier(cardGrade(id))+")"))+". They cost nothing, and each adds an action card you choose." : "Soreila ship parts: none yet. Over a third of its contracts award one. It costs nothing and adds any action card you choose.",
    ];
    if(filling<usual.opens![0] && crew<3) problem("Hard to open Soreila","You have "+many(crew,"crew member")+". Opening Soreila takes 4 Crew between you and your allies.");
  }
  // Small changes worth making: try each one and keep the best two.
  const tries:[string,Record<string,number>][]=[["Add a Reactor",{reactor:1}],["Add a Thruster",{thruster:1}],["Add a Shield",{shield:1}],["Add a Damage 2",{damage2:1}]];
  if(deck.miss && !helpers(build,"miss").length) tries.push(["Trash a Miss",{miss:-1}]);
  if(deck.damage1) tries.push(["Trash a Damage 1",{damage1:-1}]);
  for(const from of new Set(swappers.map(id=>buildParts[id]!.ability!.swaps!))) {
    const kind=Object.keys(deck).find(card=>deck[card]!>0 && (from==="miss" ? card==="miss" : cardMatches(card,from)));
    if(kind) tries.push(["Swap a "+name(kind)+" for Dark Matter",{[kind]:-1,darkMatter:1}]);
  }
  const gains=tries.map(([text,change])=>({text,score:rating(strength(withCards(build,change),nomad),scale.finished).percent-grade.finished.percent})).filter(x=>x.score>=2).sort((a,b)=>b.score-a.score);
  grade.ideas=gains.slice(0,2).map(x=>x.text+": moves it past about "+x.score+"% more finished builds.");
  return grade;
}
export const buildMethod="The grade deals hands from your exact deck, including what each ship part adds, and flies every printed contract alone. It then adds the grades of your crew and ship parts and takes away for hazards left. "
  +"How much each counts was set from "+buildGames.toLocaleString("en-US")+" computer games: in those games, the better-rated build halfway belonged to the winner in "+percentText(buildChecks.mid)+" of pairs ("+percentText(buildChecks.midNomad)+" with Nomad). "
  +"Abilities that only help allies, pay credits or reputation, or need several contracts to charge count through the card's own grade, not the dealt hands.";
export const buildScaleText="S beats 95% of builds, A 82%, B 65%, C 45%, D 25%, E 10%.";

// End-of-game ratings.
type RawSeat={seat:number;name:string;won:boolean;cards:Record<string,number>;parts:string[]};
export type FinalBuilds={gameId:string;you:number|null;nomad:boolean;seats:RawSeat[]};
export type FinalBuildRating={seat:number;name:string;won:boolean;you:boolean;build:Build;grade:BuildGrade};
/** Every player's cards at the end of one of the viewer's own online games, or null when they were not recorded. */
export async function getFinalBuilds(client:AnalyticsRpcClient,gameId:string):Promise<FinalBuilds|null> {
  const {data,error}=await client.rpc<FinalBuilds>("get_my_final_builds",{p_game:gameId});
  if(error) throw new Error(error.message || "The final builds could not be loaded.");
  return data && Array.isArray(data.seats) ? data : null;
}
export function rateFinalBuilds(data:FinalBuilds):FinalBuildRating[] {
  return data.seats.map(seat=>{
    const crew=Object.entries(seat.cards).flatMap(([id,n])=>id.startsWith("w-") ? Array<string>(n).fill(id) : []);
    const deck=Object.fromEntries(Object.entries(seat.cards).filter(([id])=>!id.startsWith("w-") && !id.startsWith("p-")));
    const build:Build={crew,parts:seat.parts,deck};
    return {seat:seat.seat,name:seat.name,won:seat.won,you:seat.seat===data.you,build,grade:gradeBuild(build,data.nomad)};
  }).sort((a,b)=>b.grade.finished.score-a.grade.finished.score);
}

/** A build as link text, so it can be shared and reopened. */
export function writeBuild(build:Build) {
  return [...build.parts.map(id=>build.picks?.[id] ? id+"~"+build.picks[id] : id),...build.crew,...Object.entries(build.changes ?? {}).filter(([,n])=>n).map(([kind,n])=>kind+"~"+n)].join(".");
}
export function readBuild(text?:string|string[]|null):Build {
  const build:Build={crew:[],parts:[],picks:{},changes:{}};
  for(const item of (Array.isArray(text) ? text[0] ?? "" : text ?? "").split(".")) {
    const [id="",extra]=item.split("~");
    if(changeableCards.includes(id)) {const n=Math.trunc(Number(extra));if(n) build.changes![id]=Math.max(-20,Math.min(20,n));}
    else if(flightCardById.has(id) && ![...build.crew,...build.parts].includes(id)) {
      if(id.startsWith("w-")) build.crew.push(id);
      else if(build.parts.length<shipLimit) {build.parts.push(id);if(extra && choiceCards.includes(extra)) build.picks![id]=extra;}
    }
  }
  return build;
}
