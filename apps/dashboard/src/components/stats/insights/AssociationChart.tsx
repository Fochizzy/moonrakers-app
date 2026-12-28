"use client";

import Image from "next/image";
import {useMemo,useState} from "react";
import {associationCaption,associationDetails,associationEvidence,associationMethod,associationPosition,associationRows,associationSorts,associationText,defaultParty,flightCardThumbnail,
  partyLabel,partySizes,type AssociationOutcome,type FlightReport} from "@moonrakers/analytics-contract";
import {Choices} from "../Choices";
import shared from "../StrategyCharts.module.css";
import styles from "./Insights.module.css";

export function AssociationChart({report,party,onParty,sort,onSort}:{report?:FlightReport;party:number|null;onParty:(party:number)=>void;sort:AssociationOutcome;onSort:(sort:AssociationOutcome)=>void}) {
  const [open,setOpen]=useState<string|null>(null),size=party ?? defaultParty(report);
  const rows=useMemo(()=>associationRows(report,size,sort),[report,size,sort]);
  return <><h2>Cards tied to wins and mission success</h2><p>{associationCaption}</p>
    <div className={shared.controls}><Choices label="Sort by" items={associationSorts} value={sort} onSelect={onSort}/>
      <label>Players on the mission<select className="select" value={size} onChange={e=>onParty(Number(e.target.value))}>{partySizes.map(n=><option key={n} value={n}>{partyLabel(n)}</option>)}</select></label></div>
    <div className={styles.panel}><div className={styles.legend}><span><i className={styles.dot}/>Game wins</span><span><i className={styles.ring}/>Mission success · {partyLabel(size)}</span></div>
      <div className={styles.scale} aria-hidden="true"><span>−1</span><span>0</span><span>+1</span></div>
      {rows.map(row=>{const expanded=open===row.key;return <div key={row.key} className={styles.association}>
        <button type="button" aria-expanded={expanded} onClick={()=>setOpen(expanded?null:row.key)}
          aria-label={row.label+". Game wins "+associationText(row.game)+", "+associationEvidence(row.game,"game")+". Mission success "+associationText(row.mission)+", "+associationEvidence(row.mission,"mission")}>
          {row.art ? <Image src={flightCardThumbnail(row.art)} width={40} height={50} unoptimized alt=""/> : <span className={styles.badge}>{row.group==="Crew actions"?"Actions":"Draw"}</span>}
          <span className={styles.rowBody}><strong>{row.label}</strong><span className={styles.track}>
            {row.game?.r!=null && <i className={styles.dot} style={{left:associationPosition(row.game.r)+"%"}}/>}{row.mission?.r!=null && <i className={styles.ring} style={{left:associationPosition(row.mission.r)+"%"}}/>}</span>
            <small>● Wins {associationText(row.game)} · {row.game?.games ?? 0} {row.game?.games===1?"game":"games"}</small><small>◯ Missions {associationText(row.mission)} · {row.mission?.games ?? 0} {row.mission?.games===1?"game":"games"}</small></span></button>
        {expanded && <div className={styles.split}>{associationDetails(row,size).map(d=><div key={d.key}><strong>{d.title} · {d.value}</strong>{d.shares.map(s=><p key={s.label}>{s.label} · {s.value} of deck</p>)}<small>{d.evidence}</small></div>)}</div>}</div>;})}
    </div><p className={styles.note}>{associationMethod}</p></>;
}
