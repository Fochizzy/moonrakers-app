import {rankFlightCards} from "./cardRankings.ts";
import type {Build,FlightMeasures} from "./buildFlight.ts";

// The three readings a build grade is made of, shared with the script that sets the scale.

let grades:Map<string,number>|null=null;
/** A card's own grade from its text and the bundled simulator, so a saved game keeps the same rating. */
export function cardGrade(id:string) {
  grades ??= new Map([...rankFlightCards("Crew"),...rankFlightCards("Ship part")].map(row=>[row.card.id,row.score]));
  return grades.get(id) ?? 60;
}
/** Card grades above (or below) a C, in tiers. Soreila's prototypes carry their own grades here. */
export function buildQuality(build:Build) {
  return [...build.crew,...build.parts].reduce((n,id)=>n+(cardGrade(id)-60)/10,0);
}
/** Crew, ship parts and upgraded cards: what a player paid for or was awarded. */
export function buildSize(build:Build) {
  const upgraded=Object.entries(build.deck ?? build.changes ?? {}).reduce((n,[kind,count])=>n+(/(Plus|X)$/.test(kind) ? Math.max(0,count) : 0),0);
  return build.crew.length+build.parts.length+upgraded;
}
export function sizeGroup(size:number) {return String(Math.min(12,Math.max(0,size)));}
/** With Nomad, half the flights reading comes from Soreila's own contracts, which are harder and pay more prestige. */
export function buildReadings(m:FlightMeasures,quality:number,nomad:boolean):[number,number,number] {
  const home=(m.carried+m.won)/2,away=(m.soreila+m.soreilaWon)/2;
  return [nomad ? (home+away)/2 : home,quality,m.hazards];
}
