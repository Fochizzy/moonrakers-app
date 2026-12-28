"use client";

import Link from "next/link";
import { useState } from "react";
import {
  comparisonMethod, flightCoverage, flightDescription, flightGroups, flightRows, flightRowTitle,
  flightScopeLabels, flightScopes, flightSections, flightValue, pairFlightRows,
  type FlightComparison, type FlightReport, type FlightRow,
} from "@moonrakers/analytics-contract";
import { DashboardPanel } from "@/components/ui/DashboardPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import styles from "./FlightStatisticsView.module.css";

type Props = { report: FlightReport | null; comparison: FlightComparison | null; size: number | null; initialSection?: string | null };

export function FlightStatisticsView({report, comparison, size, initialSection}: Props) {
  const [selected, setSelected] = useState(initialSection || "net");
  const section = flightSections.find(s => s.id === selected) ?? flightSections[0]!;
  const paired = comparison ? pairFlightRows(comparison,section) : [];
  const rows = report ? flightRows(report,section) : [];
  function chooseStatistic(value: string) {
    setSelected(value);
    const url = new URL(window.location.href);
    url.searchParams.set("stat", value);
    window.history.replaceState(window.history.state, "", url);
  }
  function cells(row?: FlightRow) {
    return <>{section.columns.map((c,index) => <td key={c.label}>{row ? flightValue(row,c,index) : "—"}</td>)}<td>{row ? row.n : "No sample"}</td></>;
  }
  return (
    <section className="view-stack">
      <PageHeader title="Flight statistics" copy={comparison ? "Compare your results with all recorded Table games." : "Your most recent 100 saved human Table games."}
        eyebrow="Online games" actions={<Link className="btn" href="/app/game-coach">Game Coach</Link>} meta={report ? flightCoverage(report) : undefined} />
      <DashboardPanel>
        <form className={styles.filters} method="get">
          <label>Statistic
            <select className="select" name="stat" value={section.id} onChange={e => chooseStatistic(e.target.value)}>
              {flightGroups.map(group => <optgroup key={group} label={group}>{flightSections.filter(s => s.group === group)
                .map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</optgroup>)}
            </select>
          </label>
          <label>View
            <select className="select" name="view" defaultValue={comparison ? "compare" : "tables"} onChange={e => e.currentTarget.form?.requestSubmit()}>
              <option value="compare">Yours vs Global</option><option value="tables">Your tables</option>
            </select>
          </label>
          <label>Players at the table
            <select className="select" name="size" defaultValue={size ?? ""} onChange={e => e.currentTarget.form?.requestSubmit()}>
              <option value="">All sizes</option>{[2,3,4,5].map(n => <option key={n} value={n}>{n} players</option>)}
            </select>
          </label>
        </form>
        {comparison && <div className={styles.coverage}>{flightScopes.map(scope =>
          <p key={scope}><strong>{flightScopeLabels[scope]}</strong> {flightCoverage(comparison[scope])}</p>)}</div>}
      </DashboardPanel>
      <DashboardPanel>
        <h2>{section.title}</h2><p className="muted">{flightDescription(section,Boolean(comparison))}</p>
        {comparison && <p className="muted">{comparisonMethod(section)}</p>}
        {rows.length || paired.length ? <div className="table-scroll" role="region" aria-label={section.title} tabIndex={0}>
          <table className="data-table"><thead><tr><th className="col-text" scope="col">Breakdown</th>
            {comparison && <th scope="col">Scope</th>}
            {section.columns.map(c => <th scope="col" key={c.label}>{c.label}</th>)}<th scope="col">{section.sample}</th>
          </tr></thead>{comparison ? paired.map(pair => <tbody key={pair.key}>{flightScopes.map((scope,index) => <tr key={scope}>
            {index === 0 && <th scope="rowgroup" rowSpan={2} className="col-text">{pair.title}</th>}
            <th scope="row">{flightScopeLabels[scope]}</th>{cells(pair[scope])}</tr>)}</tbody>) :
            <tbody>{rows.map((row,i) => <tr key={[row.card ?? "",row.name,i].join("/")}>
              <th scope="row" className="col-text">{flightRowTitle(row)}</th>{cells(row)}</tr>)}</tbody>}
          </table></div> : <p>{(report?.games ?? comparison?.global.games) === 0 ? "No saved online games match this table size." :
            section.id === "objectives" ? "No eligible verified draft observations for this view." : "No eligible observations for this statistic yet."}</p>}
      </DashboardPanel>
    </section>
  );
}
