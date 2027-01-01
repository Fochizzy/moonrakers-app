// What each card does on a flight, and the contracts to fly, for grading builds.
// node scripts/generate-build-cards.cjs <Table checkout> packages/analytics-contract/src/buildCards.ts
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const [table,output]=process.argv.slice(2);
if(!table || !output) throw Error("Provide the Table checkout and an output TypeScript file.");
const context={};vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(table,"src/cards.js"),"utf8"),context);
const {byId,start}=context.CARDS,needs=["reactor","thruster","shield","damage","crew"];
const ids=[...fs.readFileSync(path.join(__dirname,"../packages/analytics-contract/src/flightCardReference.ts"),"utf8").matchAll(/"([wp]-[^"]+)":/g)].map(m=>m[1]);

/** One way to play a crew card, in the grader's terms. Zeroes are left out. */
function play(e) {
  const fill={...e.reduce},result={};
  const add=(kind,n)=>{fill[kind]=(fill[kind] ?? 0)+n;};
  if(e.as) { // Played as a basic card: it fills the need and does what the basic card does.
    const times=e.times ?? 1;
    add(e.as,(e.value ?? 1)*times);
    // Crew played as a Reactor, Thruster or Shield set off what those cards set off. Abilities that say
    // "Damage card" want a numbered card, so crew that count as damage do not. Lowering a need never does.
    if(e.as!=="damage") result.as=e.as;
    if(e.as==="reactor") result.act=2*times;
    if(e.as==="thruster") result.cards=2*times;
    if(e.as==="shield") result.block=times;
  }
  if(e.turn?.to) add(e.turn.to,1);
  if(e.damage) add("damage",e.damage);
  const io=e.io && e.use ? e.use : {};
  if(io.damage) add("damage",io.damage);
  const number=(key,...values)=>{const n=values.reduce((s,v)=>s+(Number(v) || 0),result[key] ?? 0);if(n) result[key]=n;};
  number("act",e.act,io.act);number("cards",e.cards,io.cards,e.lookPlay?1:0,e.search,e.retrieveCrew);
  number("any",e.reduceAny,e.pickNeed);number("block",e.block,io.block,e.negateAll?3:0,e.negateDie);
  number("hazard",e.hazard,e.die);number("prestige",e.prestige);
  if(Object.keys(fill).length) result.fill=fill;
  if(e.actionsPer) result.act=(result.act ?? 0)+1;
  if(e.cardsPerShield) result.cards=(result.cards ?? 0)+1;
  // Cards it takes from the hand: any card (a Miss costs nothing to give up), or one certain kind.
  if(e.trash || e.discard) result.take=["any",(e.trash ?? 0)+(e.discard ?? 0)];
  if(e.trashDM) result.take=["darkMatter",e.trashDM];
  if(e.discardShields) {result.take=["shield",1];result.cards=e.discardShields;}
  if(e.freeFam) result.free=e.freeFam;
  if(e.missHand) result.miss=1;
  if(e.trash || e.trashTop || e.mayTrash) result.thins=1;
  return result;
}
function crew(e) {
  if(e.roll) return {roll:e.roll.map(r=>play({...e,roll:undefined,...r}))};
  if(e.modes) return {modes:Object.values(e.modes).filter(m=>!m.trashSelf).map(m=>play({...e,modes:undefined,...m}))};
  return {modes:[play(e)]};
}
// Ship abilities the flight model can play out. Any other ability is judged by the card's own grade.
const passive=["startAct","handLimit","diceLess","diceMore","firstReactorAct","firstShieldDouble","firstShieldFree","firstDamageFree","firstDamageDraw",
  "freeReactor","thrusterMore","phaseCore","railGun","shieldDamage","siphonEach","dieDraw","leadCards","freeTop"];
/** Uses a part gives cards in hand: [cards used, actions spent, what happens, times per contract]. Damage + counts as Damage 2. */
function uses(e) {
  const a=e.active,give=e.give ? play(e.give) : {},times=e.once ? 1 : 0,list=[];
  const use=(from,cost,result,max=times)=>{if(Object.keys(result).length) list.push([from,cost,result,max]);};
  if(a==="dark" && e.dm) use(Array(e.dm.n).fill("darkMatter"),1,play(e.dm));
  if(a==="missAsAny") for(const as of ["reactor","thruster","shield","damage1"]) use(["miss"],1,{as});
  if(a==="playAs" && e.to) for(const as of e.to) use([e.from],1,{as});
  if(a==="d1as3") use(["damage1"],1,{as:"damage3"});
  if(a==="combo") use(e.cards,1,{fill:{damage:e.damage}});
  if(a==="twinLaser") use(["damage1","damage1"],1,{fill:{damage:4}});
  if(a==="fuse") use(["damage1"],0,{act:2});
  if(a==="trashFor") use([e.from],0,give);
  if(a==="discardFor") use([e.fam],0,give);
  if(a==="trashBlock") use(["any"],0,{block:1},1);
  if(a==="cardsForNeed") use(Array(e.n).fill(e.unique ? "different" : "any"),0,{any:e.lower},1);
  if(a==="twoForShield") use(["any","any"],1,{as:"shield"});
  if(a==="pairAsAny") for(const as of ["reactor","thruster","shield","damage1"]) use(["same","same"],1,{as});
  if(a==="dumpDraw" && e.who==="me") use(["any"],0,{cards:1},3);
  if(a==="reform") use(["any"],0,{thins:1},1);
  // Charges that one feed fills. Slower ones pay back over several contracts.
  if(a==="io" && e.feed && e.use?.n===1) use(Array(e.feed.n).fill(e.feed.fam),0,play(e.use));
  if(a==="io" && e.feed?.trash) use([e.feed.fam],0,{prestige:(e.use.prestige ?? 0)/e.use.n},1);
  return list;
}
const parts={},crews={};
for(const id of ids) {
  const card=byId[id];
  if(!card) throw Error("Unknown card "+id);
  if(id.startsWith("w-")) {crews[id]={cost:card.cost,...crew(card.effect)};continue;}
  const ability={};
  for(const key of passive) if(card.effect[key]) ability[key]=card.effect[key];
  if(card.effect.reduce) ability.reduce=card.effect.reduce;
  if(card.effect.missing) ability.missing=card.effect.missing;
  if(card.effect.holding) ability.holding=card.effect.holding;
  if(card.effect.allFreeD1) ability.freeDamage1=1;
  if(card.effect.active==="playAs" && card.effect.from==="crew") ability.crewAsDamage=1;
  const list=uses(card.effect);
  if(list.length) ability.uses=list;
  if(card.effect.active==="dark") ability.swaps=card.effect.from;
  parts[id]={adds:card.adds,...(Object.keys(ability).length ? {ability} : {})};
}
const contracts=Object.values(byId).filter(c=>/^c-/.test(c.id) && (c.deck==="printed" || c.exp) && !c.headToHead && !c.die && c.sector)
  .map(c=>[needs.map(k=>c.need[k]),c.flex ?? 0,c.dice,c.prestige,c.sector==="sorelia"?1:0,c.proto ?? 0,c.unlocks?1:0]);
const line=(object)=>Object.entries(object).map(([id,value])=>"  "+JSON.stringify(id)+": "+JSON.stringify(value)+",").join("\n");
fs.writeFileSync(output,`// Generated by scripts/generate-build-cards.cjs from the Moonrakers Table rules.
export type NeedKind = "reactor"|"thruster"|"shield"|"damage"|"crew";
export type CrewPlay = {act?:number;cards?:number;any?:number;block?:number;hazard?:number;prestige?:number;thins?:number;fill?:Partial<Record<NeedKind,number>>;
  /** Cards it takes from the hand, the family that is free afterwards, and a new Miss put in the hand. */
  take?:[string,number];free?:NeedKind;miss?:number;
  /** The basic card it is played as, for abilities that react to one. */
  as?:string};
/** Cards used, actions spent, result, and times per contract (0: no limit). "same" cards match, "different" ones do not. */
export type PartUse = [string[],number,CrewPlay,number];
export type PartAbility = {[key in ${passive.map(k=>JSON.stringify(k)).join("|")}]?:number} & {
  reduce?:Partial<Record<NeedKind,number>>;missing?:{kind:string;cards:number};
  holding?:{kind:string;cards:number};freeDamage1?:number;
  /** Crew may be played as damage equal to their cost. They still count as crew. */
  crewAsDamage?:number;uses?:PartUse[];
  /** What it swaps for Dark Matter, for good. */
  swaps?:string};
/** The deck every player starts with. */
export const startingDeck: Record<string,number> = ${JSON.stringify(start)};
/** Cards a ship part puts in the deck for good, and the ability the flight model plays out. "any" is the owner's choice. */
export const buildParts: Record<string,{adds:string[];ability?:PartAbility}> = {
${line(parts)}
};
/** A crew card's choices, or its three hazard die results: blank, single, double. */
export const buildCrew: Record<string,{cost:number;modes?:CrewPlay[];roll?:CrewPlay[]}> = {
${line(crews)}
};
/** Needs (reactor, thruster, shield, damage, crew), free-choice need, hazard dice, prestige, on Soreila, prototype reward, opens Soreila. */
export const buildContracts: [number[],number,number,number,number,number,number][] = [
${contracts.map(c=>"  "+JSON.stringify(c)+",").join("\n")}
];
`);
console.log(Object.keys(parts).length+" parts, "+Object.keys(crews).length+" crew, "+contracts.length+" contracts");
