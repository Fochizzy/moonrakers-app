"use client";

import Image from "next/image";
import {useMemo,useState} from "react";
import {actionCardNames,buildMethod,buildScaleText,flightCardById,flightCardThumbnail,rateFinalBuilds,type FinalBuilds as Data} from "@moonrakers/analytics-contract";
import {DashboardPanel} from "@/components/ui/DashboardPanel";
import {SectionHeading} from "@/components/ui/SectionHeading";
import styles from "./FinalBuilds.module.css";

/** Rates every player's build at the end of a saved game. `data` is null when the game did not record cards. */
export function FinalBuilds({data,failed=false}:{data:Data|null;failed?:boolean}) {
  return <DashboardPanel padding="normal"><SectionHeading eyebrow="Final builds" title="Build ratings"/>
    {data ? <Ratings data={data}/> : <p>{failed ? "The build ratings could not be loaded. Reload the page to try again."
      : "This game did not record each player's cards. Builds are rated for games finished on Moonrakers Table."}</p>}</DashboardPanel>;
}
function Ratings({data}:{data:Data}) {
  const rated=useMemo(()=>rateFinalBuilds(data),[data]),[seat,setSeat]=useState(data.you ?? rated[0]!.seat);
  const selected=rated.find(r=>r.seat===seat) ?? rated[0]!,grade=selected.grade,cards=[...selected.build.parts,...selected.build.crew];
  return <div className={styles.stack}>
    <p>Each player&apos;s crew, ship and deck when the game ended, compared with other finished builds.</p>
    <div className={styles.players} role="group" aria-label="Player">{rated.map(r=><button key={r.seat} type="button" aria-pressed={r===selected} onClick={()=>setSeat(r.seat)}>
      <b>{r.grade.finished.tier}</b><span>{r.name}{r.you?" (you)":""}<small>{r.grade.finished.score}/100{r.won?" · Winner":""}</small></span></button>)}</div>
    <div className={styles.cards}>{cards.map((id,i)=>{const card=flightCardById.get(id);return <figure key={id+i}>
      {card && <a href={card.art} target="_blank" rel="noreferrer" aria-label={"Enlarge "+card.name}><Image src={flightCardThumbnail(card.art)} unoptimized alt="" width={92} height={126}/></a>}
      <figcaption>{card?.name ?? id}</figcaption></figure>;})}{!cards.length && <p>No crew or ship parts at the end.</p>}</div>
    <p className={styles.lead}><b>Grade {grade.finished.tier}</b> Beats {grade.finished.percent}% of finished builds, and {grade.size.percent}% of builds with as many cards.</p>
    <section><h3>Balance</h3>{grade.problems.map(p=><div className={styles.problem} key={p.title}><h4>{p.title}</h4><p>{p.text}</p></div>)}
      {!grade.problems.length && <p>No balance problems found.</p>}{grade.strengths.map(text=><p className={styles.strength} key={text}>{text}</p>)}</section>
    {grade.ideas.length>0 && <section><h3>What would have helped</h3>{grade.ideas.map(text=><p key={text}>{text}</p>)}</section>}
    {grade.soreila && <section><h3>Soreila</h3>{grade.soreila.map(text=><p key={text}>{text}</p>)}</section>}
    <section><h3>By the numbers</h3><table className={styles.table}><thead><tr><th scope="col">Measure</th><th scope="col">This build</th><th scope="col">Typical</th></tr></thead>
      <tbody>{grade.facts.map(f=><tr key={f.label}><th scope="row">{f.label}</th><td>{f.value}</td><td>{f.typical}</td></tr>)}</tbody></table>
      <p>Deck: {grade.deck.map(c=>c.count+" "+(actionCardNames[c.card] ?? c.card)).join(", ")}</p></section>
    <details><summary>How builds are rated</summary><p>{buildMethod}</p><p>{buildScaleText}</p></details>
  </div>;
}
