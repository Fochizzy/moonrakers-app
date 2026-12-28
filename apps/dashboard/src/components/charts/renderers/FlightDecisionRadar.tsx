"use client";

import Link from "next/link";
import {useState} from "react";
import {decisionAxes, decisionRadarDrawing, radarDenominator, radarPosition, radarReading, radarRing,
  radarScopeNames, radarScopes, type DecisionAxis, type DecisionRadarData} from "@moonrakers/analytics-contract";
import {DashboardPanel} from "@/components/ui/DashboardPanel";
import styles from "../../stats/FlightStatisticsView.module.css";

export function FlightDecisionRadar({data,size}: {data:DecisionRadarData|null;size:number|null}) {
  const [selected,setSelected]=useState<DecisionAxis>("hand");
  const axis=decisionAxes.find(a=>a.id===selected)!;
  const draws={yours:decisionRadarDrawing(data?.yours ?? {}),global:decisionRadarDrawing(data?.global ?? {})};
  return <DashboardPanel>
    <h2>Flight decision radar</h2>
    <p>Compare your signed-in seat with Global. Each spoke runs from 0% to 100%. A longer spoke means the outcome occurred more often.</p>
    <form method="get" className={styles.decisionControls}><input type="hidden" name="mode" value="flights"/>
      <label>Players at the table<select className="select" name="size" defaultValue={size ?? ""} onChange={e=>e.currentTarget.form?.requestSubmit()}>
        <option value="">All sizes</option>{[2,3,4,5].map(n=><option key={n} value={n}>{n} players</option>)}</select></label></form>
    {!data ? <p>Flight radar could not be loaded. Refresh to retry.</p> : <>
      <div className={styles.radarLegend}><span>● Yours</span><span>◯ Global · dashed line</span></div>
      <svg viewBox="0 0 320 210" role="img" aria-label="Personal and global flight decision percentages" className={styles.decisionRadar}>
        {[.25,.5,.75,1].map(r=><polygon key={r} points={radarRing(r)} stroke="var(--border-strong)" fill="none"/>)}
        {decisionAxes.map((a,i)=>{const p=radarPosition(i,1),label=radarPosition(i,1.19);return <g key={a.id}>
          <line x1={160} y1={105} x2={p.x} y2={p.y} stroke="var(--border-strong)"/>
          <text x={label.x} y={label.y+3} textAnchor={i===1||i===2?"start":i===4||i===5?"end":"middle"} fill="var(--text)" fontSize={10}>{a.short}</text></g>;})}
        {radarScopes.map(scope=><g key={scope} stroke={scope==="yours"?"var(--signal)":"#f4bd74"}>
          <path d={draws[scope].lines} fill="none" strokeWidth={2} strokeDasharray={scope==="global"?"5 3":undefined}/>
          {draws[scope].points.map((p,i)=>p && <circle key={i} cx={p.x} cy={p.y} r={scope==="global"?5:3}
            fill={scope==="global"?"none":"var(--signal)"} strokeWidth={2}/>)}</g>)}
      </svg>
      <p className={styles.decisionCaption}>Missing measurements leave a gap. Select a spoke below for its counts and source report.</p>
      <div className={styles.radarAxes}>{decisionAxes.map(a=><button type="button" key={a.id} aria-label={[a.label,"Yours",radarReading(data.yours[a.id]),"Global",radarReading(data.global[a.id])].join(" ")} aria-pressed={selected===a.id} onClick={()=>setSelected(a.id)}>
        <strong>{a.label}</strong><span>Yours {radarReading(data.yours[a.id])}</span><span>Global {radarReading(data.global[a.id])}</span></button>)}</div>
      <div aria-live="polite" className={styles.radarEvidence}><h3>{axis.label}</h3><p>{axis.meaning}</p>
        {radarScopes.map(s=><p key={s}><b>{radarScopeNames[s]}</b> · {radarDenominator(data[s][axis.id],axis.unit)}</p>)}
        <Link href={"/flight-statistics?stat="+axis.stat+(size?"&size="+size:"")}>Open supporting report</Link></div>
    </>}
  </DashboardPanel>;
}
