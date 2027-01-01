"use client";

import Image from "next/image";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useMemo,useState,useTransition} from "react";
import {cardTiers,filterRankedCards,flightCardThumbnail,rankFlightCards,rankingActivity,rankingExplanation,rankingMethod,
  rankCardHistory,rankHistoryMethod,movementBadge,movementDetail,movementMethod,movementSummary,type MovementPeriod,
  rankingScopeLabel,rankingStatus,rankingStages,recruitmentMethod,type RankingStage,simulationFinding,simulationMethod,simulationSummary,type CardSimulations,tierGuide,type CardKind,type RankingEvidence,type RankingScope,
  graphParams,payoffCaption,payoffMethod,type PayoffData,compareCards,flightCardById,pickCard,pickLabel} from "@moonrakers/analytics-contract";
import {CardComparison} from "./CardComparison";
import {RankHistory} from "./RankHistory";
import {PayoffChart} from "./insights/PayoffChart";
import styles from "./CardRankings.module.css";

export function CardRankings({evidence,live=null,payoff=null,size=null,initialScope="global"}:{evidence:RankingEvidence|null;live?:CardSimulations|null;payoff?:PayoffData|null;size?:number|null;initialScope?:RankingScope}) {
  const router=useRouter(), [pending,startTransition]=useTransition();
  const [kind,setKind]=useState<CardKind>("Crew"), [scope,setScope]=useState<RankingScope>(initialScope);
  const [stage,setStage]=useState<RankingStage>("Overall");
  const [tier,setTier]=useState("All"), [query,setQuery]=useState(""), [limit,setLimit]=useState(10);
  const [period,setPeriod]=useState<MovementPeriod>("all"), [movedOnly,setMovedOnly]=useState(false);
  const ranked=useMemo(()=>rankFlightCards(kind,evidence?.[scope],stage,live,period),[kind,evidence,scope,stage,live,period]);
  const histories=useMemo(()=>rankCardHistory(kind,evidence?.[scope],stage,live),[kind,evidence,scope,stage,live]);
  const [picked,setPicked]=useState<string[]>([]);
  const comparison=useMemo(()=>picked.length===2?compareCards([picked[0]!,picked[1]!],evidence,stage,live,payoff):null,[picked,evidence,stage,live,payoff]);
  const waiting=picked.length===1?flightCardById.get(picked[0]!):undefined;
  const hasMovement=!!ranked[0]?.movement, showMoved=hasMovement && movedOnly;
  const filtered=useMemo(()=>filterRankedCards(ranked,tier,query,showMoved),[ranked,tier,query,showMoved]);
  useEffect(()=>{
    const refreshVisible=()=>{if(document.visibilityState==="visible") startTransition(()=>router.refresh());};
    const timer=window.setInterval(refreshVisible,90_000);
    document.addEventListener("visibilitychange",refreshVisible);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",refreshVisible);};
  },[router]);
  function chooseSize(value:string) {
    const url=new URL(window.location.href);
    if(value) url.searchParams.set("size",value); else url.searchParams.delete("size");
    startTransition(()=>router.replace(url.pathname+url.search,{scroll:false}));
  }
  const chartHref=(params:Record<string,string>)=>"/strategy-charts?"+new URLSearchParams(graphParams({...params,scope,size}));
  return <>
    <div><Link className="btn" href={chartHref({chart:"stages"})}>Compare grades across stages</Link></div>
    <div className={styles.controls}>
      <div className={styles.toggle} role="group" aria-label="Card type">{(["Crew","Ship part"] as const).map(type=>
        <button type="button" key={type} aria-pressed={kind===type} onClick={()=>{setKind(type);setLimit(10);}}>
          {type==="Crew"?"Crew":"Ship parts"}</button>)}</div>
      <div className={styles.toggle} role="group" aria-label="Play data">{(["global","yours"] as const).map(value=>
        <button type="button" key={value} aria-pressed={scope===value} onClick={()=>{setScope(value);setLimit(10);}}>
          {rankingScopeLabel[value]}</button>)}</div>
      <label>Players at the table<select className="select" disabled={pending} value={String(size ?? "")} onChange={e=>chooseSize(e.target.value)}>
        <option value="">All table sizes</option>{[2,3,4,5].map(n=><option key={n} value={n}>{n}-player tables</option>)}</select></label>
      <label>Game stage<select className="select" value={stage} onChange={e=>{setStage(e.target.value as RankingStage);setLimit(10);}}>
        {rankingStages.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
      <label>Tier<select className="select" value={tier} onChange={e=>{setTier(e.target.value);setLimit(10);}}>
        <option value="All">All tiers</option>{cardTiers.map(t=><option key={t} value={t}>{t} tier</option>)}</select></label>
      <label>Find a card<input type="search" className="select" value={query} onChange={e=>{setQuery(e.target.value);setLimit(10);}}/></label>
    </div>
    <div className={styles.method}><details><summary>How grades change</summary><p>{rankingMethod}</p><p>{tierGuide}</p><p>{movementMethod}</p><p>{rankHistoryMethod}</p><p>{simulationMethod}</p><p>{recruitmentMethod}</p><p>{payoffMethod}</p>
      <p>Global uses all eligible recorded seats, including yours. Yours uses your recorded seat. Armory decisions and ability uses add context. Rankings refresh when you return and every 90 seconds while this page is open.</p></details>
      <button className="btn" type="button" disabled={pending} onClick={()=>startTransition(()=>router.refresh())}>{pending?"Refreshing…":"Refresh play data"}</button></div>
    {!evidence && <p role="status">Live play data is unavailable. Showing the ability and simulator grades.</p>}
    <p className={styles.count} aria-live="polite">{filtered.length} of {ranked.length} {kind==="Crew"?"crew":"ship parts"} · {rankingScopeLabel[scope]}</p>
    <p className={styles.count}>{simulationSummary(live)}</p>
    <p className={styles.count}>{payoffCaption}</p>
    <div className={styles.changes}>
      <div className={styles.toggle} role="group" aria-label="Rank movement">
        {(["all","latest"] as const).map(value=>
          <button type="button" key={value} aria-pressed={period===value} onClick={()=>{setPeriod(value);setLimit(10);}}>
            {value==="all"?"Since testing began":"Latest batch"}</button>)}
      </div>
      <label><input type="checkbox" disabled={!hasMovement} checked={showMoved}
        onChange={event=>{setMovedOnly(event.target.checked);setLimit(10);}}/>Moved only</label>
      <p className={styles.count} aria-live="polite">{movementSummary(ranked,live,period)}</p>
    </div>
    <div className={styles.changes}><p className={styles.count} aria-live="polite">{waiting?waiting.name+" is chosen. Press Compare on a second card.":"Press Compare on two cards to see them side by side."}</p>
      {waiting && <button className="btn" type="button" onClick={()=>setPicked([])}>Cancel</button>}</div>
    {comparison && <CardComparison comparison={comparison} filters={(size?size+"-player tables":"All table sizes")+" · "+(stage==="Overall"?"Whole game":stage+" game")}
      yoursNote={evidence?null:"Your recorded play could not be loaded."} onClose={()=>setPicked([])} onChange={id=>setPicked(pickCard(picked,id))}/>}
    <div className={styles.list}>{filtered.slice(0,limit).map(row=><article key={row.card.id} aria-label={row.card.name} className={styles.card}>
      <a className={styles.art} href={row.card.art} target="_blank" rel="noreferrer" aria-label={"Enlarge "+row.card.name+" card art"}>
        <Image src={flightCardThumbnail(row.card.art)} unoptimized alt={row.card.name} width={140} height={192}/>
      </a>
      <div className={styles.info}><div className={styles.line}><span className={styles.rank}>#{row.rank}
        {row.movement && <span className={styles.movement} role="img" aria-label={movementDetail(row)} title={movementDetail(row)}
          data-direction={row.movement.places>0?"up":row.movement.places<0?"down":"flat"}>{movementBadge(row)}</span>}</span>
        <span className={styles.grade} data-tier={row.tier}>{row.tier} tier</span><span>{row.score}/100</span></div>
        <h2>{row.card.name}</h2><p className={styles.reason}>{row.why}</p>
        <p className={styles.timing}><strong>{kind==="Crew"?"Best to recruit":"Best to install"} · {row.window}</strong><br/>{row.timing}</p><small>{rankingStatus(row)} · {row.card.cost}</small>
        <p><button className="btn" type="button" aria-pressed={picked.includes(row.card.id)} aria-label={pickLabel(picked,row.card.id)+", "+row.card.name}
          onClick={()=>setPicked(pickCard(picked,row.card.id))}>{pickLabel(picked,row.card.id)}</button></p>
      </div>
      <RankHistory name={row.card.name} series={histories[row.card.id]}/>
      <div className={styles.evidence}>
        {payoff ? <PayoffChart data={payoff} scope={scope} cardId={row.card.id}/> : <p>Purchase results are unavailable.</p>}
        <details><summary>Grade and play evidence</summary><Link href={chartHref({card:row.card.id})}>Stage chart for {row.card.name}</Link>
          {row.movement && <p>{movementDetail(row)}</p>}<p>{rankingExplanation(row)}</p><p>{simulationFinding(row)}</p>
          {rankingActivity(row.play).map(line=><p key={line}>{line}</p>)}{row.install && <p>Installing adds {row.install}.</p>}
          <details><summary>Read card text</summary><p>{row.card.ability}</p></details>
        </details>
      </div></article>)}</div>
    {!filtered.length && <p>{showMoved?"No cards matching these filters changed rank.":"No cards match this search and tier."}</p>}
    {filtered.length>limit && <button className="btn" type="button" onClick={()=>setLimit(n=>n+10)}>Show more cards</button>}
  </>;
}
