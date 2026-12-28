"use client";

import { useState } from "react";
import {
  flightCoverage, flightGroups, flightRows, flightRowTitle, flightSections, flightValue, type FlightReport,
} from "@moonrakers/analytics-contract";
import { DashboardPanel } from "@/components/ui/DashboardPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import styles from "./FlightStatisticsView.module.css";

type Props = { report: FlightReport; size: number | null; initialSection?: string | null };
export function FlightStatisticsView({report, size, initialSection}: Props) {
  const [selected, setSelected] = useState(initialSection || "net");
  const section = flightSections.find(s => s.id === selected) ?? flightSections[0]!;
  const rows = flightRows(report,section);
  function chooseStatistic(value: string) {
    setSelected(value);
    const url = new URL(window.location.href);
    url.searchParams.set("stat", value);
    window.history.replaceState(window.history.state, "", url);
  }
  return (
    <section className="view-stack">
      <PageHeader title="Flight statistics" copy="Your most recent 100 saved human Table games."
        eyebrow="Online games" meta={flightCoverage(report)} />
      <DashboardPanel>
        <form className={styles.filters} method="get">
          <label>Statistic
            <select className="select" name="stat" value={section.id} onChange={e => chooseStatistic(e.target.value)}>
              {flightGroups.map(group => <optgroup key={group} label={group}>{flightSections.filter(s => s.group === group)
                .map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</optgroup>)}
            </select>
          </label>
          <label>Players at the table
            <select className="select" name="size" defaultValue={size ?? ""} onChange={e => e.currentTarget.form?.requestSubmit()}>
              <option value="">All sizes</option>{[2,3,4,5].map(n => <option key={n} value={n}>{n} players</option>)}
            </select>
          </label>
        </form>
      </DashboardPanel>
      <DashboardPanel>
        <h2>{section.title}</h2><p className="muted">{section.description}</p>
        {rows.length ? <div className="table-scroll" role="region" aria-label={section.title} tabIndex={0}>
          <table className="data-table"><thead><tr><th className="col-text" scope="col">Breakdown</th>
            {section.columns.map(c => <th scope="col" key={c.label}>{c.label}</th>)}<th scope="col">{section.sample}</th>
          </tr></thead><tbody>{rows.map((row,i) => <tr key={[row.card ?? "",row.name,i].join("/")}>
            <th scope="row" className="col-text">{flightRowTitle(row)}</th>
            {section.columns.map((c,index) => <td key={c.label}>{flightValue(row,c,index)}</td>)}<td>{row.n}</td>
          </tr>)}</tbody></table></div> :
          <p>{!report.games ? "No saved online games match this table size." :
            section.id === "objectives" && !report.verified ? "Draft details need a verified Table seat." : "No eligible observations for this statistic yet."}</p>}
      </DashboardPanel>
    </section>
  );
}

