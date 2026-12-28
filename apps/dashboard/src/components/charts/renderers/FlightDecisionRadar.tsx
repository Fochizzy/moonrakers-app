"use client";

import Link from "next/link";
import {useState} from "react";
import {decisionAxes,decisionRadarDrawing,radarDenominator,radarDiamond,radarGameLabel,radarLayers,radarOverlayNotice,
  radarPosition,radarReading,radarRing,graphKeys,graphParams,type DecisionAxis,type DecisionRadarData,type RadarGameData} from "@moonrakers/analytics-contract";
import {GraphTurnList} from "@/components/stats/insights/GraphTurnList";
import {DashboardPanel} from "@/components/ui/DashboardPanel";
import styles from "../../stats/FlightStatisticsView.module.css";

const ink={yours:"var(--signal)",global:"#f4bd74",game:"#d8b4fe"};
const dash={yours:undefined,global:"5 3",game:"2 4"};
const symbols={yours:"●",global:"◯",game:"◇"};

export function FlightDecisionRadar({data,size,game,requested=false}:{data:DecisionRadarData|null;size:number|null;game?:RadarGameData|null;requested?:boolean}) {
  const [selected,setSelected]=useState<DecisionAxis>("hand"),[visible,setVisible]=useState(true);
  const axis=decisionAxes.find(a=>a.id===selected)!;
  const layers=data?radarLayers(data,game,visible):[],notice=radarOverlayNotice(game,requested);
  return <DashboardPanel>
    <h2>Flight decision radar</h2>
    <p>Each spoke shows how often an outcome occurred, from 0% to 100%. Yours and Global include the selected game wherever it qualifies.</p>
    <div className={styles.radarFilters}><form method="get" className={styles.decisionControls}><input type="hidden" name="mode" value="flights"/>
      <label>Players at the table<select className="select" name="size" defaultValue={size ?? ""} onChange={e=>e.currentTarget.form?.requestSubmit()}>
        <option value="">All sizes</option>{[2,3,4,5].map(n=><option key={n} value={n}>{n} players</option>)}</select></label></form>
      {game?.games.length ? <form method="get" className={styles.decisionControls}><input type="hidden" name="mode" value="flights"/>
        {size && <input type="hidden" name="size" value={size}/>}
        <label>Game to overlay<select key={game.selectedId ?? "unavailable"} name="gameId" className="select" defaultValue={game.selectedId ?? ""}
          onChange={e=>e.currentTarget.form?.requestSubmit()}>
          {!game.selectedId && <option value="" disabled>Choose a recorded game</option>}
          {game.games.map(g=><option key={g.id} value={g.id}>{radarGameLabel(g)}</option>)}</select></label></form> : null}
    </div>
    {!data ? <p>Flight radar could not be loaded. Refresh to retry.</p> : <>
      {game?.selectedId && <label className={styles.gameToggle}><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/> Show this game</label>}
      {notice && <p className={styles.decisionCaption}>{notice}</p>}
      {game===null && <p className={styles.decisionCaption}>The game overlay could not be loaded. Refresh to retry.</p>}
      <div className={styles.radarLegend}>{layers.map(l=><span key={l.key} style={{color:ink[l.key]}}>{symbols[l.key]} {l.label}</span>)}</div>
      <svg viewBox="0 0 320 210" role="img" aria-label={layers.map(l=>l.label).join(", ")+" flight decision percentages"} className={styles.decisionRadar}>
        {[.25,.5,.75,1].map(r=><polygon key={r} points={radarRing(r)} stroke="var(--border-strong)" fill="none"/>)}
        {decisionAxes.map((a,i)=>{const p=radarPosition(i,1),label=radarPosition(i,1.19);return <g key={a.id}>
          <line x1={160} y1={105} x2={p.x} y2={p.y} stroke="var(--border-strong)"/>
          <text x={label.x} y={label.y+3} textAnchor={i===1||i===2?"start":i===4||i===5?"end":"middle"} fill="var(--text)" fontSize={10}>{a.short}</text></g>;})}
        {layers.map(layer=>{const drawing=decisionRadarDrawing(layer.samples);return <g key={layer.key} data-layer={layer.key} stroke={ink[layer.key]}>
          {drawing.lines && <path d={drawing.lines} fill="none" strokeWidth={2} strokeDasharray={dash[layer.key]}/>}
          {drawing.points.map((p,i)=>p && (layer.key==="game" ? <polygon key={i} points={radarDiamond(p)} fill="none" strokeWidth={2}/> :
            <circle key={i} cx={p.x} cy={p.y} r={layer.key==="global"?5:3} fill={layer.key==="global"?"none":ink.yours} strokeWidth={2}/>))}</g>;})}
      </svg>
      <p className={styles.decisionCaption}>A point at the center is a measured zero. An unmeasured spoke has no point. Select a spoke for its counts.</p>
      <div className={styles.radarAxes}>{decisionAxes.map(a=>{const readings=layers.map(l=>l.label+" "+radarReading(l.samples[a.id]));return <button
        type="button" key={a.id} aria-label={[a.label,...readings].join(" ")} aria-pressed={selected===a.id} onClick={()=>setSelected(a.id)}>
        <strong>{a.label}</strong><span>{readings.join(" · ")}</span></button>;})}</div>
      <div aria-live="polite" className={styles.radarEvidence}><h3>{axis.label}</h3><p>{axis.meaning}</p>
        {layers.map(l=><p key={l.key}><b>{l.label}</b> · {radarDenominator(l.samples[axis.id],axis.unit)}</p>)}
        <GraphTurnList key={axis.id} graphKey={graphKeys.radar(axis.id)} size={size} gameId={requested?game?.selectedId:null}/>
        <div className={styles.radarLinks}><Link href={"/flight-statistics?stat="+axis.stat+(size?"&size="+size:"")}>Open supporting report</Link>
          {game?.selectedId && <Link href={"/app/game-coach?"+new URLSearchParams(graphParams({view:"strategy",gameId:game.selectedId,size}))}>Review this game</Link>}</div></div>
    </>}
  </DashboardPanel>;
}
