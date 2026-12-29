import Link from "next/link";
import { soreliaTable } from "@moonrakers/analytics-contract";
import { FullAppLink } from "@/components/ui/FullAppLink";

export const metadata = { title: "Soreila unlock statistics · Moonrakers" };
const fmt = (n: number) => n.toLocaleString("en-US");
const rate = (n: number, total: number) => (n/total).toLocaleString("en-US",{style:"percent",maximumFractionDigits:1});

export default function SoreliaPage() {
  const total = soreliaTable[0]!;
  return <main className="preview-main view-stack">
    <header className="page-header"><h1 className="page-header__title">Soreila unlock statistics</h1><FullAppLink /></header>
    <section><h2>When Soreila opens</h2>
      <p>In {fmt(total.games)} Nomad games of AI self-play, {fmt(total.opened)} tables opened Soreila by completing Anomaly Detected. The median unlock came in round {total.median}.</p>
      <div className="table-scroll" role="region" aria-label="Simulated unlocks by table size" tabIndex={0}>
        <table className="data-table"><caption>AI self-play by table size</caption>
          <thead><tr>{["Players","Nomad games","Unlocked","Unlock rate","Anomaly attempts","Median round","Middle half of unlocks"].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{soreliaTable.map(s=><tr key={s.size}><th scope="row">{s.size==="all"?"All sizes":s.size}</th>
            <td>{fmt(s.games)}</td><td>{fmt(s.opened)}</td><td>{rate(s.opened,s.games)}</td><td>{fmt(s.attempts)}</td>
            <td>{s.median}</td><td>Rounds {s.q1}–{s.q3}</td></tr>)}</tbody></table>
      </div>
    </section>
    <section><h2>What those games paid out</h2><p>Soreila contracts awarded {fmt(total.prestige)} prestige across all players, including {fmt(total.later)} after the unlock mission. Players installed {fmt(total.parts)} prototypes and collected {fmt(total.bonus)} bonus cards.</p></section>
    <section><h2>Recorded Table games</h2><p>Compare unlocks at your own tables with the global results in Flight statistics. Choose a table size to compare games with the same number of players.</p>
      <Link className="btn" href="/flight-statistics?stat=soreliaUnlocks">Open recorded-game statistics</Link></section>
  </main>;
}
