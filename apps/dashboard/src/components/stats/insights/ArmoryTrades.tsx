"use client";

import Image from "next/image";
import {useMemo,useState} from "react";
import {armoryCaption,armoryMethod,armoryRows,armorySummary,distinctGames,flightCardThumbnail,formatShare,ownedCardRows,refillOutcomes,type CardKind,type FlightReport} from "@moonrakers/analytics-contract";
import {Choices} from "../Choices";
import shared from "../StrategyCharts.module.css";
import styles from "./Insights.module.css";

const page=8;
function Art({uri}:{uri:string|null}) { return uri ? <Image src={flightCardThumbnail(uri)} alt="" unoptimized width={52} height={65}/> : null; }
export function ArmoryTrades({report,initialCard}:{report?:FlightReport;initialCard?:string}) {
  const [kind,setKind]=useState<CardKind>(initialCard?.startsWith("p-")?"Ship part":"Crew"),[view,setView]=useState<"row"|"owned">("row");
  const [search,setSearch]=useState(""),[limit,setLimit]=useState(page),[open,setOpen]=useState<string|null>(initialCard || null);
  const market=useMemo(()=>armoryRows(report,kind),[report,kind]),owned=useMemo(()=>ownedCardRows(report,kind),[report,kind]);
  const match=(row:{name:string})=>row.name.toLowerCase().includes(search.trim().toLowerCase());
  const rows=market.filter(match),cards=owned.filter(match),count=view==="row"?rows.length:cards.length;
  function follow(id:string) {
    const next=market.find(row=>row.id===id);
    if(next) {setSearch(next.name);setOpen(id);} else {setKind(id.startsWith("p-")?"Ship part":"Crew");setSearch("");setOpen(id);setLimit(200);}
  }
  return <><h2>Bought or traded out of the Armory</h2><p>{armoryCaption}</p>
    <div className={shared.controls}><Choices label="Card type" items={[{key:"Crew",label:"Crew"},{key:"Ship part",label:"Ship parts"}] as const} value={kind} onSelect={v=>{setKind(v);setSearch("");setLimit(page);}}/>
      <Choices label="Armory view" items={[{key:"row",label:"Armory row"},{key:"owned",label:"Owned cards"}] as const} value={view} onSelect={v=>{setView(v);setLimit(page);}}/>
      <label>Find a card<input type="search" className="select" value={search} onChange={e=>{setSearch(e.target.value);setLimit(page);}}/></label></div>
    <div className={styles.panel}>{view==="row" && <div className={styles.legend}><span><i className={styles.bought}/>Bought</span><span><i className={styles.traded}/>Traded out</span></div>}
      {view==="row" ? rows.slice(0,limit).map(row=>{const expanded=open===row.id;return <div key={row.id} className={styles.association}>
        <button type="button" aria-expanded={expanded} aria-label={row.name+". "+armorySummary(row)} onClick={()=>setOpen(expanded?null:row.id)}><Art uri={row.art}/>
          <span className={styles.rowBody}><strong>{row.name}</strong>{row.boughtRate!==null && <><span className={styles.stack}>{row.bought>0 && <i className={styles.bought} style={{flexGrow:row.bought}}/>}{row.traded>0 && <i className={styles.traded} style={{flexGrow:row.traded}}/>}</span>
            <small>{formatShare(row.boughtRate)} bought · {formatShare(1-row.boughtRate)} traded out</small></>}<small>{armorySummary(row)}</small></span></button>
        {expanded && <div className={styles.refills}><h3>What replaced it</h3>{!!row.traded && <p>Traded out by an Armory action {row.armoryAction} times and by a Reputation action {row.reputationAction} times.</p>}
          {!row.refills.length && <p>{row.traded?"No replacement has been identified for these trade-outs.":"This card has not been traded out."}</p>}
          {row.refills.map(refill=><div key={refill.id ?? "unknown"} className={styles.refill}><Art uri={refill.art}/><div><strong>{refill.name}</strong><small>{refill.trades} {refill.trades===1?"trade-out":"trade-outs"} · {distinctGames(refill.games)}</small>
            {refillOutcomes(refill).map(o=><p key={o.key}>{o.count} · {o.label}</p>)}{refill.wait!==null && <small>Median {refill.wait} {refill.wait===1?"turn":"turns"} on display</small>}
            {!!refill.id && <button type="button" className="btn" onClick={()=>follow(refill.id!)}>Follow {refill.name}</button>}</div></div>)}</div>}</div>;})
        : cards.slice(0,limit).map(row=><div key={row.id} className={styles.refill}><Art uri={row.art}/><div><strong>{row.name}</strong>{row.facts.map(f=><small key={f.label}>{f.count} · {f.label}</small>)}</div></div>)}
      {!count && <p>{search?"No cards match that search.":"No Armory choices have been recorded for this selection."}</p>}</div>
    {count>limit && <button type="button" className="btn" onClick={()=>setLimit(n=>n+page)}>Show more cards</button>}<p className={styles.note}>{armoryMethod}</p></>;
}
