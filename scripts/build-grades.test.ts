import assert from "node:assert/strict";
import test from "node:test";
import {buildParts,flightCards,gradeBuild,buildDeck,rateFinalBuilds,readBuild,writeBuild,type Build} from "../packages/analytics-contract/src/index.ts";
import {buildCrew} from "../packages/analytics-contract/src/buildCards.ts";
import {cardMatches,measureBuild} from "../packages/analytics-contract/src/buildFlight.ts";

const build=(parts:string[]=[],changes:Record<string,number>={},crew:string[]=[]):Build=>({parts,changes,crew});
const carried=(b:Build)=>measureBuild(b).carried;
const titles=(b:Build,nomad=false)=>gradeBuild(b,nomad).problems.map(p=>p.title).join(" | ");

test("every card has flight data, and a build always gets the same grade",()=>{
  for(const card of flightCards) assert.ok(card.id.startsWith("w-") ? buildCrew[card.id] : buildParts[card.id],card.name);
  const b=build(["p-fe-sos","p-ov-mg-raid"],{},["w-b-sella-pelleon"]);
  assert.deepEqual(gradeBuild(b).finished,gradeBuild({...b,parts:[...b.parts].reverse()}).finished);
});
test("a ship part's added cards go in the deck, and a Soreila part adds the chosen card",()=>{
  assert.equal(buildDeck(build(["p-ov-the-tributor"])).miss,5);
  assert.equal(buildDeck({...build(["p-no-the-seer"]),picks:{"p-no-the-seer":"reactorPlus"}}).reactorPlus,1);
});
test("Misses count against a build only when nothing uses them",()=>{
  const idle=build([],{miss:5}),sos=build(["p-fe-sos"],{miss:4});
  assert.ok(carried(sos)>carried(idle)+0.2);
  assert.match(titles(idle),/Misses with no use/);
  assert.doesNotMatch(titles(sos),/Miss/);
  assert.match(gradeBuild(sos).strengths.join(" "),/S\.?O\.?S/i);
});
test("Dark Matter works with the right parts, and is explained without them",()=>{
  const swap={miss:-1,damage1:-2,thruster:-1,darkMatter:4};
  assert.ok(carried(build(["p-dm-prism-canister","p-dm-pod-coils","p-dm-photon-cannon"],swap))>carried(build([],{...swap,darkMatter:7}))+0.2);
  assert.match(titles(build([],{darkMatter:3})),/Dark Matter with no use/);
  assert.match(titles(build(["p-dm-prism-canister"])),/Too little Dark Matter/);
});
test("upgraded cards keep their basic type, and Damage + is a Damage 2",()=>{
  for(const [card,from] of [["damagePlus","damage2"],["damagePlus","damage"],["shieldPlus","shield"],["shieldX","shield"],["reactorX","reactor"],["thrusterPlus","thruster"]] as const) assert.ok(cardMatches(card,from),card);
  assert.ok(!cardMatches("damagePlus","damage1"));
  assert.ok(carried(build(["p-st-ignition-canister"],{damagePlus:3}))>carried(build([],{damagePlus:3,damage2:1})));
});
test("crew always count as crew, and only crew played as a card set off what it sets off",()=>{
  // Every crew card fills some of the Crew need, whatever else it is played as.
  const none=measureBuild(build([],{damage1:2})).needs.crew;
  assert.equal(none,0);
  for(const id of Object.keys(buildCrew)) assert.ok(measureBuild(build([],{},[id])).needs.crew>0,id);
  assert.equal(buildCrew["w-b-redacted"]!.modes![0]!.as,"shield");
  assert.equal(buildCrew["w-b-dana-powalki"]!.modes![0]!.as,undefined,"a card that says Damage card wants a numbered one");
  assert.ok(!cardMatches("w-b-tantin-al-vale","damage2"));
});
test("wild cards are worth having, and the Replicator needs two exact copies",()=>{
  const blast=build(["p-st-blast-converter"],{damage3:3});
  assert.ok(carried(blast)>carried(build([],{damage3:3+buildParts["p-st-blast-converter"]!.adds.filter(k=>k==="damage3").length}))+0.02);
  assert.match(gradeBuild(blast).strengths.join(" "),/Flexible.*draw on one, hazard protection on the next/);
  assert.deepEqual(Object.entries(buildParts).filter(([,p])=>p.ability?.uses?.some(([from])=>from.includes("same"))).map(([id])=>id),["p-b-replicator-mk1"]);
  assert.match(gradeBuild(build(["p-b-replicator-mk1"],{miss:2})).strengths.join(" "),/two matching cards/);
});
test("balance problems are named in plain words",()=>{
  assert.match(titles(build([],{thruster:5,reactor:-2})),/More cards than actions/);
  assert.match(titles(build([],{reactor:6})),/More actions than cards/);
  assert.match(titles(build([],{shield:-2})),/Weak at .*Shield/);
});
test("Soreila counts opening it, its contracts and its ship parts",()=>{
  const lines=gradeBuild(build(["p-no-the-providence"],{},["w-b-sella-pelleon"]),true).soreila!;
  assert.match(lines[0]!,/4 Crew/);assert.match(lines[1]!,/3 prestige/);assert.match(lines[2]!,/Providence/);
  assert.equal(gradeBuild(build()).soreila,null);
  assert.ok(measureBuild(build([],{},["w-b-sella-pelleon","w-b-ada-massa","w-b-nella-van-daval"])).opens>measureBuild(build()).opens);
});
test("saved games rate each player's recorded cards",()=>{
  const rated=rateFinalBuilds({gameId:"g",you:0,nomad:false,seats:[
    {seat:0,name:"A",won:false,cards:{reactor:3,thruster:2,shield:2,damage1:2,miss:5},parts:[]},
    {seat:1,name:"B",won:true,cards:{reactor:4,thruster:3,shield:2,damage2:2,reactorPlus:1,"w-b-sella-pelleon":1,"w-b-nella-van-daval":1},parts:["p-b-the-clone-bay"]}]});
  assert.deepEqual(rated.map(r=>r.name),["B","A"]);
  assert.equal(rated[1]!.you,true);
  assert.deepEqual(rated[0]!.build.crew,["w-b-sella-pelleon","w-b-nella-van-daval"]);
  assert.match(rated[1]!.grade.problems.map(p=>p.title).join(),/5 Misses with no use/);
});
test("a build survives its link",()=>{
  const b:Build={crew:["w-b-sella-pelleon"],parts:["p-no-the-seer","p-fe-sos"],picks:{"p-no-the-seer":"thrusterX"},changes:{miss:-1,darkMatter:2}};
  assert.deepEqual(readBuild(writeBuild(b)),b);
  assert.deepEqual(readBuild("nope.miss~x.p-fe-sos.p-fe-sos").parts,["p-fe-sos"]);
});
