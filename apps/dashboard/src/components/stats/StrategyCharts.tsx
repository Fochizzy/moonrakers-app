"use client";

import Image from "next/image";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useMemo,useState,useTransition} from "react";
import {
  gameCountCaption,gameCountScale,heatmapCell,missionHeatMeasures,engineCaption,engineRules,flightCardArtForId,flightCardById,flightCardThumbnail,gapCaption,
  sampleDetail,simulationSummary,type CardSimulations,stageCaption,stageCoordinates,stageLines,strategyMatrix,strategyOutcomes,strategyScopes,strategyViews,
  type MissionHeatMeasure,type CardKind,type StageLine,type StagePoint,type StrategyData,type StrategyOutcome,type StrategyScope,type StrategyView,
  graphKeys,graphParams,type AssociationOutcome,type ContractRole,
} from "@moonrakers/analytics-contract";
import {Choices} from "./Choices";
import {ArmoryTrades} from "./insights/ArmoryTrades";
import {AssociationChart} from "./insights/AssociationChart";
import {ContractReturns} from "./insights/ContractReturns";
import {GraphTurnList} from "./insights/GraphTurnList";
import styles from "./StrategyCharts.module.css";

function StageFigure({line,highlight}:{line:StageLine;highlight?:StagePoint["stage"]}) {
  const points=stageCoordinates(line.points);
  return <article className={styles.card} aria-label={line.card.name}>
    <div className={styles.cardTitle}>
      <a href={line.card.art} target="_blank" rel="noreferrer" aria-label={"Enlarge "+line.card.name+" art"}>
        <Image width={72} height={85} alt={line.card.name} unoptimized src={flightCardThumbnail(line.card.art)}/></a>
      <div><h3>{line.card.name}</h3><strong>{line.card.kind==="Crew"?"Recruit":"Install"} · {line.window}</strong><p>{line.timing}</p></div>
    </div>
    <svg aria-hidden="true" viewBox="0 0 300 88" className={styles.plot}>
      {[11,45,79].map((y,i)=><g key={y}><line x1="21" x2="292" y1={y} y2={y} stroke="currentColor" opacity=".3" strokeDasharray="2 4"/>
        <text x="1" y={y+3} fill="currentColor" fontSize="8">{[100,50,0][i]}</text></g>)}
      <polyline points={points.map(p=>p.x+","+p.y).join(" ")} fill="none" stroke="var(--signal)" strokeWidth="2.5"/>
      {points.map(p=><circle key={p.x} cx={p.x} cy={p.y} r="4" fill="var(--signal)"/>)}
    </svg>
    <div className={styles.points}>{line.points.map(p=><div key={p.stage} data-reviewed={p.stage===highlight}>
      <span>{p.stage}</span><b>{p.grade} · {p.score}</b>
      <span>{p.buys==null?"No buy sample":p.buys+" paid "+(p.buys===1?"buy":"buys")}</span>
      <small>{p.bots} bot {p.bots===1?"buyer":"buyers"}</small>{p.stage===highlight && <small>Reviewed purchase</small>}</div>)}</div>
  </article>;
}

function Timing({data,cardId,stage,live}:{data:StrategyData[StrategyScope]|undefined;cardId:string;stage?:StagePoint["stage"];live:CardSimulations|null}) {
  const initial=flightCardById.get(cardId);
  const [kind,setKind]=useState<CardKind>(initial?.kind ?? "Crew"),[search,setSearch]=useState(initial?.name ?? "");
  const [limit,setLimit]=useState(4);
  const lines=useMemo(()=>stageLines(kind,data,live),[kind,data,live]);
  const visible=lines.filter(line=>line.card.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <><h2>Card value by game stage</h2><p>{stageCaption}</p>
    <p className={styles.legend}>{simulationSummary(live)}</p>
    <div className={styles.controls}><Choices label="Card type" items={[{key:"Crew",label:"Crew"},{key:"Ship part",label:"Ship parts"}]}
      value={kind} onSelect={key=>{setKind(key);setSearch("");setLimit(4);}}/>
      <label>Find a card<input type="search" value={search} className="select" onChange={e=>{setSearch(e.target.value);setLimit(4);}}/></label></div>
    <div className={styles.cards}>{visible.slice(0,limit).map(line=><StageFigure key={line.card.id} line={line} highlight={line.card.id===cardId?stage:undefined}/>)}</div>
    {!visible.length && <p>No cards match that search.</p>}
    {visible.length>limit && <button type="button" className="btn" onClick={()=>setLimit(n=>n+4)}>Show more cards</button>}</>;
}

function MatrixFigure({view,data,scope,initialOutcome,initialCell,initialMeasure,size,gameId}:{size:number|null;gameId?:string;view:"engine"|"shortfalls";data:StrategyData|undefined;
  scope:StrategyScope;initialOutcome:StrategyOutcome;initialCell?:string;initialMeasure:MissionHeatMeasure}) {
  const [outcome,setOutcome]=useState<StrategyOutcome>(initialOutcome),[selected,setSelected]=useState<string|null>(initialCell ?? null);
  const [measure,setMeasure]=useState<MissionHeatMeasure>(initialMeasure);
  const onMissions=view==="engine" && outcome==="mission";
  const display=onMissions ? (measure==="games"?"games":"missionRate") : "rate";
  const matrix=strategyMatrix(view,data,scope,outcome,selected);
  const isEngine=view==="engine";
  return <><h2>{isEngine?"Actions versus card draw":"Mission shortfalls by party size"}</h2>
    {isEngine && <Choices label="Outcome" items={strategyOutcomes} value={outcome} onSelect={next=>{setOutcome(next);setSelected(null);}}/>}
    {onMissions && <Choices label="Mission heatmap display" items={missionHeatMeasures} value={measure} onSelect={setMeasure}/>}
    <p>{isEngine?engineCaption[outcome]:gapCaption}</p>
    <div className={styles.matrixPanel}><table className={styles.matrix}>
      <caption>{isEngine?"Share of deck with 2+ action crew →":"Players on the mission →"}</caption>
      <thead><tr><th scope="col">{isEngine?"2+ draw crew":"One short"}</th>{matrix.columns.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{matrix.rows.map(row=><tr key={row.label}><th scope="row">{row.label}</th>{row.cells.map(cell=>{
        const shown=heatmapCell(cell.sample,matrix.unit,display,!!data);
        return <td key={cell.key}><button type="button" aria-pressed={matrix.selection===cell.key} data-empty={!cell.sample}
          aria-label={cell.label+", "+shown.description} style={{backgroundColor:shown.color}} onClick={()=>setSelected(cell.key)}>
          {shown.value}{shown.caption && <small className={styles.cellCount}>{shown.caption}</small>}</button></td>;
      })}</tr>)}</tbody>
    </table>{display==="games" ? <><p className={styles.legend}>{gameCountCaption}</p>
      <div className={styles.countLegend} aria-label="Number of games color scale">{gameCountScale.map(b=><span key={b.min}>
        <i aria-hidden="true" style={{backgroundColor:b.color}}/>{b.label}</span>)}</div></> :
      <p className={styles.legend}>– No sample · Select a cell for counts{isEngine?"":" and contracts"}.</p>}</div>
    <section className={styles.detail} aria-live="polite"><h3>{matrix.heading}</h3>
      {strategyScopes.map(s=><p key={s.key}><b>{s.label}</b> · {sampleDetail(matrix.detail[s.key],matrix.unit)}</p>)}
      {!isEngine && <><h4>Contracts · {scope==="yours"?"Yours":"Global"}</h4>
        {matrix.contracts.length?<ul>{matrix.contracts.map(contract=>{
          const art=flightCardArtForId(contract.id);
          return <li key={contract.id}>{art && <a href={art} target="_blank" rel="noreferrer" aria-label={"Enlarge "+contract.name+" contract"}>
            <Image unoptimized alt="" width={35} height={42} src={flightCardThumbnail(art)}/></a>}
            <span>{contract.name}</span><b>{contract.count} {contract.count===1?"failure":"failures"}</b></li>;
        })}</ul>:<p>{matrix.detail[scope]?"No contracts ended with this exact gap.":"No measured failures at this party size."}</p>}</>}
      <GraphTurnList key={view+outcome+matrix.selection} graphKey={isEngine?graphKeys.engine(outcome,matrix.selection):graphKeys.gap(matrix.selection)} size={size} gameId={gameId}/>
    </section>
    {isEngine && <p className={styles.legend}>{engineRules}</p>}</>;
}

function query(params:Parameters<typeof graphParams>[0]) { return new URLSearchParams(graphParams(params)).toString(); }

export function StrategyCharts({data,live=null,initialView="stages",initialCard="",initialScope="global",initialStage,initialOutcome="game",initialCell,initialMeasure="rate",size=null,gameId,initialParty=null,initialRole="Solo leader",initialSort="game"}:{
  live?:CardSimulations|null;
  data:StrategyData|null;initialView?:StrategyView;initialCard?:string;initialScope?:StrategyScope;initialStage?:StagePoint["stage"];initialOutcome?:StrategyOutcome;initialCell?:string;initialMeasure?:MissionHeatMeasure;size?:number|null;
  gameId?:string;initialParty?:number|null;initialRole?:ContractRole;initialSort?:AssociationOutcome;
}) {
  const router=useRouter(),[pending,startTransition]=useTransition();
  const [view,setView]=useState<StrategyView>(initialView),[scope,setScope]=useState<StrategyScope>(initialScope);
  const [party,setParty]=useState(initialParty),[role,setRole]=useState(initialRole),[sort,setSort]=useState(initialSort);
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==="visible") startTransition(()=>router.refresh());};
    const timer=window.setInterval(refresh,90_000);document.addEventListener("visibilitychange",refresh);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[router]);
  function chooseSize(value:string) {
    const url=new URL(window.location.href);
    if(value) url.searchParams.set("size",value); else url.searchParams.delete("size");
    startTransition(()=>router.replace(url.pathname+url.search,{scroll:false}));
  }
  return <div className={styles.root}>
    <div className={styles.controls}><Choices label="Strategy chart" items={strategyViews} value={view} onSelect={setView}/>
      <Choices label="Play data" items={strategyScopes} value={scope} onSelect={setScope}/>
      <label>Players at the table<select className="select" disabled={pending} value={String(size ?? "")} onChange={e=>chooseSize(e.target.value)}>
        <option value="">All table sizes</option>{[2,3,4,5].map(n=><option key={n} value={n}>{n}-player tables</option>)}</select></label></div>
    {!data && <div role="status">Recorded play is unavailable. <button className="btn" disabled={pending} onClick={()=>startTransition(()=>router.refresh())}>Retry play data</button></div>}
    {view==="stages"?<Timing data={data?.[scope]} cardId={initialCard} stage={initialStage} live={live}/>
      :view==="associations"?<AssociationChart report={data?.reports[scope]} party={party} onParty={setParty} sort={sort} onSort={setSort}/>
      :view==="armory"?<ArmoryTrades key={scope} report={data?.reports[scope]} initialCard={initialCard}/>
      :view==="returns"?<ContractReturns key={role+scope} data={data?.reports} scope={scope} role={role} onRole={setRole} initialCard={initialCard} size={size} gameId={gameId}/>
      :<MatrixFigure size={size} gameId={gameId} key={view} data={data ?? undefined} scope={scope} view={view}
      initialOutcome={view===initialView?initialOutcome:"game"} initialCell={view===initialView?initialCell:undefined} initialMeasure={initialMeasure}/>}
    <nav aria-label="Related reports" className={styles.related}><a href={"/app/game-coach?"+query({view:"strategy",size,gameId})}>Game Coach</a><Link href={"/card-rankings?"+query({size,scope})}>Card Rankings</Link>
      <a href={"/app/combos?"+query({view:"steps",size,scope})}>Combos</a><Link href={"/flight-statistics?"+query({size})}>Flight statistics</Link></nav>
  </div>;
}
