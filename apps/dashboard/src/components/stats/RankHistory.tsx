import {useMemo,useState} from "react";
import {rankHistoryPlot,type RankPoint} from "@moonrakers/analytics-contract";
import styles from "./RankHistory.module.css";

export function RankHistory({name,series}:{name:string;series?:RankPoint[]}) {
  const [selectedGames,setSelectedGames]=useState<number|null>(null);
  const plot=useMemo(()=>series && series.length>1 ? rankHistoryPlot(series) : null,[series]);
  if(!plot) return <p className={styles.unavailable}>Rank history needs live test results.</p>;

  const {points,ticks,summary,middleLabel}=plot;
  const last=points.length-1;
  // Checkpoints can roll out of the history. Fall back to following live results.
  const saved=points.findIndex(point=>point.games===selectedGames);
  const index=saved<0 ? last : saved;
  const current=points[index]!;
  function select(next:number) {
    setSelectedGames(next>=last ? null : points[Math.max(0,next)]!.games);
  }
  function pickAt(clientX:number,element:HTMLElement) {
    const {left,width}=element.getBoundingClientRect();
    if(!width) return;
    const x=(clientX-left)*320/width;
    select(Math.round((x-38)*last/(306-38)));
  }

  return <section className={styles.history}>
    <div className={styles.title}><h3>Rank history</h3><strong>{summary}</strong></div>
    <div className={styles.plot} role="slider" tabIndex={0} aria-label={"Rank history for "+name}
      aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={index+1} aria-valuetext={current.label}
      onKeyDown={event=>{
        const keys:Record<string,number>={Home:0,End:last,ArrowLeft:index-1,ArrowDown:index-1,ArrowRight:index+1,ArrowUp:index+1};
        if(!Object.hasOwn(keys,event.key)) return;
        event.preventDefault();
        select(keys[event.key]!);
      }}
      onPointerDown={event=>{
        if(event.button!==0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pickAt(event.clientX,event.currentTarget);
      }}
      onPointerMove={event=>{
        if(event.currentTarget.hasPointerCapture(event.pointerId)) pickAt(event.clientX,event.currentTarget);
      }}>
      <svg aria-hidden="true" viewBox="0 0 320 98">
        {ticks.map(tick=><g key={tick.rank}>
          <line x1={38} x2={306} y1={tick.y} y2={tick.y} stroke="var(--border)"/>
          <text x={31} y={tick.y+4} textAnchor="end">{tick.rank}</text>
        </g>)}
        <line x1={current.x} x2={current.x} y1={7} y2={76} stroke="var(--muted)" strokeDasharray="3 3"/>
        <polyline points={points.map(point=>point.x+","+point.y).join(" ")} fill="none"
          stroke="var(--signal)" strokeWidth={2} strokeLinejoin="round"/>
        {points.map(point=><circle key={point.games} cx={point.x} cy={point.y} r={2.6} fill="var(--signal)"/>)}
        <circle cx={current.x} cy={current.y} r={5.3} fill="var(--level-1)" stroke="var(--signal)" strokeWidth={2}/>
        <circle cx={current.x} cy={current.y} r={2.6} fill="var(--text)"/>
        <text x={38} y={93}>Start</text>
        <text x={172} y={93} textAnchor="middle">{middleLabel}</text>
        <text x={306} y={93} textAnchor="end">Latest</text>
      </svg>
    </div>
    <div className={styles.navigation}>
      <button type="button" aria-label={"Earlier result for "+name} disabled={index===0} onClick={()=>select(index-1)}>‹</button>
      <span>{current.label}</span>
      <button type="button" aria-label={"Later result for "+name} disabled={index===last} onClick={()=>select(index+1)}>›</button>
    </div>
  </section>;
}
