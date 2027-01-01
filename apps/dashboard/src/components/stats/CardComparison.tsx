"use client";

import Image from "next/image";
import {useEffect,useRef} from "react";
import {cardComparisonMethod,flightCardThumbnail,type CardComparison as Comparison,type ComparisonRow} from "@moonrakers/analytics-contract";
import styles from "./CardComparison.module.css";

function Rows({title,rows,names}:{title:string;rows:ComparisonRow[];names:[string,string]}) {
  return <table className={styles.table}><caption>{title}</caption>
    <thead className="sr-only"><tr><th scope="col">Measure</th>{names.map(name=><th scope="col" key={name}>{name}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.label}><th scope="row">{row.label}</th>
      {([0,1] as const).map(i=><td key={i} data-better={row.better===i || undefined}>{row.values[i]}
        {row.better===i && <span className="sr-only"> (stronger)</span>}</td>)}</tr>)}</tbody></table>;
}

/** Two cards side by side: everyone's results first, then the player's own. */
export function CardComparison({comparison,filters,yoursNote,onClose,onChange}:{
  comparison:Comparison;filters:string;
  /** Why the player's own results cannot be shown, if they cannot. */
  yoursNote?:string|null;
  onClose:()=>void;onChange:(id:string)=>void;
}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  const {cards}=comparison,names:[string,string]=[cards[0].name,cards[1].name];
  return <dialog ref={ref} className={styles.dialog} aria-label={names.join(" compared with ")} onCancel={onClose}
    onClick={event=>{if(event.target===ref.current) onClose();}}>
    <div className={styles.body}>
      <div className={styles.head}><h2>Compare cards</h2><button className="btn" type="button" onClick={onClose} autoFocus>Close</button></div>
      <div className={styles.cards}>{cards.map(card=><div key={card.id}>
        <Image src={flightCardThumbnail(card.art)} unoptimized alt={card.name} width={140} height={192}/>
        <h3>{card.name}</h3><p>{card.ability}</p>
        <button className="btn" type="button" aria-label={"Replace "+card.name} onClick={()=>onChange(card.id)}>Change card</button></div>)}</div>
      <p>{filters}</p>
      {comparison.scopes.map(scope=>{
        const note=scope.scope==="yours" ? yoursNote || (scope.recorded ? null : "You have no recorded games with either card yet. These grades come from the card text and the simulator.") : null;
        return <section key={scope.scope}>{scope.scope==="yours" && yoursNote ? <h3>{scope.label}</h3> : <Rows title={scope.label} rows={scope.rows} names={names}/>}
          {note && <p>{note}</p>}</section>;
      })}
      <section><Rows title="Card facts" rows={comparison.about} names={names}/></section>
      <p>{cardComparisonMethod}</p>
    </div>
  </dialog>;
}
