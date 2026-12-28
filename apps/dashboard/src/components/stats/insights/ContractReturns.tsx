"use client";

import Image from "next/image";
import {useState} from "react";
import {contractCalculation,contractCaption,contractClusters,contractPlot,contractPoints,contractPosition,contractRange,contractRate,contractRoles,flightCardThumbnail,formatSigned,graphKeys,sampleEvidence,
  type ContractPoint,type ContractRole,type FlightComparison,type StrategyScope} from "@moonrakers/analytics-contract";
import {Choices} from "../Choices";
import {GraphTurnList} from "./GraphTurnList";
import styles from "./Insights.module.css";

const evidence=(point:ContractPoint)=>point.sample?sampleEvidence(point.sample):point.attempts+" attempts";
export function ContractReturns({data,scope,role,onRole,initialCard,size,gameId}:{data?:FlightComparison;scope:StrategyScope;role:ContractRole;onRole:(role:ContractRole)=>void;initialCard?:string;size:number|null;gameId?:string|null}) {
  const [picked,setPicked]=useState<string|null>(initialCard || null),[limit,setLimit]=useState(12);
  const points=contractPoints(data?.[scope],role),range=contractRange(data),p=contractPlot,clusters=contractClusters(points,range,30);
  const selected=points.find(point=>point.id===picked) ?? points[0],ticks=[range.low,0,range.high].filter((n,i,all)=>all.indexOf(n)===i);
  return <><h2>Mission success and net prestige</h2><p>{contractCaption}</p><Choices label="Role" items={contractRoles} value={role} onSelect={onRole}/>
    {!points.length ? <p>{data?"No contracts have been flown in this role for this selection.":"Contract results are unavailable."}</p> : <div className={styles.returns}>
      <div className={styles.panel}><small>↑ Net prestige per attempt</small><div className={styles.scatter}><svg aria-hidden="true" viewBox={"0 0 "+p.width+" "+p.height}>
        {ticks.map(n=>{const y=contractPosition({rate:0,net:n},range).y;return <g key={n}><line x1={p.left} x2={p.width-p.right} y1={y} y2={y} stroke={n===0?"var(--text)":"var(--border-strong)"}/><text x={p.left-6} y={y+4} textAnchor="end">{formatSigned(n)}</text></g>;})}
        {[0,0.5,1].map(rate=><text key={rate} x={contractPosition({rate,net:0},range).x} y={p.height-p.bottom+18} textAnchor={rate===1?"end":rate===0?"start":"middle"}>{100*rate}%</text>)}
        {clusters.map(c=>{const active=c.points.some(point=>point.id===selected?.id),many=c.points.length>1;return <g key={c.points[0]!.id}><circle cx={c.x} cy={c.y} r={many?11:7} fill={active?"var(--signal)":"var(--level-2)"} stroke="var(--signal)" strokeWidth={2}/>
          {many && <text x={c.x} y={c.y+4} textAnchor="middle" fontWeight={700} style={active?{fill:"var(--level-1)"}:undefined}>{c.points.length}</text>}</g>;})}</svg>
        {clusters.map(c=>{const at=c.points.findIndex(point=>point.id===selected?.id),next=c.points[(at+1)%c.points.length]!;return <button type="button" key={c.points[0]!.id} aria-pressed={at>=0} onClick={()=>setPicked(next.id)}
          title={c.points.map(point=>point.name+" · "+contractRate(point)+" · "+formatSigned(point.net)).join("\n")} style={{left:100*c.x/p.width+"%",top:100*c.y/p.height+"%"}}
          aria-label={c.points.length>1?c.points.length+" contracts near here. Select "+next.name:next.name+", "+contractRate(next)+", "+formatSigned(next.net)+" net prestige"}/>;})}</div>
        <small className={styles.xAxis}>Success rate →</small>{clusters.some(c=>c.points.length>1) && <small>A number marks contracts with nearly the same result. Select it again for the next one.</small>}</div>
      {selected && <section className={styles.panel} aria-live="polite"><div className={styles.refill}>{selected.art && <Image src={flightCardThumbnail(selected.art)} unoptimized alt="" width={64} height={80}/>}<div><h3>{selected.name}</h3>
        <strong>{contractRate(selected)} success · {formatSigned(selected.net)} net prestige</strong><p>{evidence(selected)}</p><small>{contractCalculation(selected)}</small></div></div>
        <GraphTurnList key={selected.id+role} graphKey={graphKeys.contract(selected.id,role)} size={size} gameId={gameId}/></section>}
      <div className={styles.contracts}><h3>All contracts</h3>{points.slice(0,limit).map(point=><button type="button" key={point.id} aria-pressed={point.id===selected?.id} onClick={()=>setPicked(point.id)}><strong>{point.name}</strong>
        <small>{contractRate(point)} · {evidence(point)} · {formatSigned(point.net)} net</small></button>)}
        {points.length>limit && <button type="button" className="btn" onClick={()=>setLimit(n=>n+12)}>Show more contracts</button>}</div></div>}</>;
}
