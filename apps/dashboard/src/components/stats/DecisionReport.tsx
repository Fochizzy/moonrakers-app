"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  decisionAbility, decisionArt, decisionFigure, decisionFinding, decisionPairs, decisionSample, decisionTurnParams,
  flightCardThumbnail, type FlightRow, type FlightSection,
} from "@moonrakers/analytics-contract";
import styles from "./FlightStatisticsView.module.css";

function Picture({id, label}: {id?:string|null; label:string}) {
  const art=decisionArt(id);
  return art ? <a href={art} target="_blank" rel="noreferrer" aria-label={"View "+label}>
    <Image unoptimized src={flightCardThumbnail(art)} alt={label} width={70} height={86} className={styles.decisionPicture} />
  </a> : null;
}

export function DecisionReport({section,rows,comparing}: {section:FlightSection;rows:FlightRow[];comparing:boolean}) {
  const [metric,setMetric]=useState(0);
  const [query,setQuery]=useState("");
  const [limit,setLimit]=useState(6);
  const pairs=useMemo(()=>decisionPairs(rows,query),[rows,query]);
  const groups=comparing ? ["yours","global"] as const : ["tables"] as const;
  const labels={yours:"Yours",global:"Global",tables:"Your tables"};
  const maximum=section.columns[metric]!.format==="percent" ? 1 :
    pairs.reduce((high,pair)=>Math.max(high,...groups.map(g=>pair[g]?.values[metric] ?? 0)),1);
  return <div className={styles.decisions}>
    <div className={styles.decisionControls}>
      <label>Measure<select className="select" value={metric} onChange={e=>setMetric(Number(e.target.value))}>
        {section.columns.map((c,i)=><option key={c.label} value={i}>{c.label}</option>)}</select></label>
      {pairs.length>6 || query || rows.length>6 ? <label>Find a breakdown<input className="select" type="search" value={query}
        onChange={e=>{setQuery(e.target.value);setLimit(6);}} /></label> : null}
    </div>
    {pairs.slice(0,limit).map(pair=>{
      const turns=(pair.yours ?? pair.tables)?.turns ?? [];
      const primary=pair.row.card ?? turns[0]?.card;
      const ability=decisionAbility(pair.row);
      return <article key={pair.key} className={styles.decisionItem}>
        <div className={styles.decisionHead}>
          <Picture id={primary} label={pair.row.cardName || (pair.row.card ? pair.title : "Contract from a recorded turn")} />
          {pair.row.relatedCard && <><span aria-hidden="true">→</span><Picture id={pair.row.relatedCard} label={pair.row.name} /></>}
          <h3>{pair.title}</h3>
        </div>
        <details className={styles.decisionDetails}>
          <summary aria-label={"Figures and turns for "+pair.title}>
            <span className={styles.decisionScopes}>{groups.map(g=>{
              const row=pair[g],value=row?.values[metric];
              return <span key={g} className={styles.decisionScope} data-scope={g}>
                <small>{labels[g]}</small><strong>{decisionFigure(row,section,metric)}</strong>
                {value!=null && <span className={styles.decisionTrack}><i style={{width:(100*value/maximum)+"%"}} /></span>}
                <small>{row ? decisionSample(row,section) : "No observations"}</small>
              </span>;
            })}</span>
            <span className={styles.decisionExpand}>Figures and recorded turns</span>
          </summary>
          {ability && <p>{ability}</p>}
          <div className="table-scroll"><table className="data-table"><thead><tr><th scope="col">Measure</th>
            {groups.map(g=><th scope="col" key={g}>{labels[g]}</th>)}</tr></thead><tbody>
            {section.columns.map((c,i)=><tr key={c.label}><th scope="row">{c.label}</th>
              {groups.map(g=><td key={g}>{decisionFigure(pair[g],section,i)}</td>)}</tr>)}</tbody></table></div>
          {turns.map((turn,i)=><div key={turn.gameId+"/"+turn.turn+"/"+i} className={styles.decisionTurn}>
            {turn.card && turn.card!==primary && <Picture id={turn.card} label="Card from this turn" />}
            <span><b>Turn {turn.turn}</b> · {turn.note}</span>
            <Link href={"/app/game-coach?"+new URLSearchParams(decisionTurnParams(turn,section.id))}>View this turn</Link>
          </div>)}
        </details>
        {section.id!=="turnStops" && section.id!=="missionShortfalls" && groups.map(g=>pair[g]?.n ? <p key={g} className={styles.decisionCaption}>
          {labels[g]} · {decisionFinding(pair[g]!,section)}</p> : null)}
      </article>;
    })}
    {!pairs.length && <p>No matching breakdowns.</p>}
    {pairs.length>limit && <button className="btn" type="button" onClick={()=>setLimit(limit+6)}>Show more breakdowns</button>}
  </div>;
}
