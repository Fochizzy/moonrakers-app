import {cardPayoff,counted,distinctGames,drawText,formatShare,formatSigned,payoffPointText,payoffPosition,sampleEvidence,sampleRate,type PayoffData,type StrategyScope} from "@moonrakers/analytics-contract";
import styles from "./Insights.module.css";

/** How soon a purchase paid off, for each third of the game. */
export function PayoffChart({data,scope,cardId}:{data:PayoffData;scope:StrategyScope;cardId:string}) {
  const payoff=cardPayoff(data,scope,cardId);
  if(!payoff) return <p><small>No recorded human purchases yet for this selection.</small></p>;
  return <section className={styles.payoff}><h3>{payoff.passive?"Flights while installed":"First benefit after buying"}</h3>
    {payoff.passive ? payoff.stages.filter(s=>s.bought).map(s=><div key={s.stage}><strong>{s.stage} · {counted(s.bought,"purchases")} · {distinctGames(s.games)}</strong>
      <p>{s.flights?sampleRate(s.flights)+" success · "+sampleEvidence(s.flights,"flights"):"No later flights"}</p>
      {s.matched ? <small>On {counted(s.matched.total,"comparable flights")}, {sampleRate(s.matched)} succeeded with it and {formatShare(s.baseline)} without. Net prestige differed by {formatSigned(s.prestige)}.</small>
        : !!s.flights && <small>No comparable flights without this part.</small>}</div>)
      : payoff.stages.filter(s=>s.bought).map(s=>{
        const at=s.points.flatMap(p=>p.sample?[{...p,...payoffPosition(p.flight,p.sample.hits/p.sample.total)}]:[]),draws=drawText(s.draws,s.bought);
        return <div key={s.stage}><strong>{s.stage} · {counted(s.bought,"purchases")} · {distinctGames(s.games)}</strong>
          <svg aria-hidden="true" viewBox="0 0 300 100">{[0,0.5,1].map(r=><g key={r}><line x1={34} x2={290} y1={payoffPosition(1,r).y} y2={payoffPosition(1,r).y} stroke="var(--border-strong)"/><text x={28} y={payoffPosition(1,r).y+4} textAnchor="end">{100*r}%</text></g>)}
            <polyline points={at.map(p=>p.x+","+p.y).join(" ")} fill="none" stroke="var(--signal)" strokeWidth={2}/>{at.map(p=><circle key={p.flight} cx={p.x} cy={p.y} r={4.5} fill="var(--signal)"><title>{"Flight "+p.flight+" · "+payoffPointText(p)}</title></circle>)}</svg>
          <div className={styles.points}>{s.points.map(p=><span key={p.flight}><small>Flight {p.flight}</small><small>{payoffPointText(p)}</small></span>)}</div>
          <small>{s.unused} unused at game end{s.removed?" · "+s.removed+" removed before use":""}</small>{draws && <small>{draws}</small>}</div>;
      })}</section>;
}
