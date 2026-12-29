"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  decisionEmpty, buildFlightChart, flightCardThumbnail, flightChartChoices, flightChartNote, flightChartOrders, flightCoverage, flightGroups,
  soreliaBenchmark, comparisonChartRows, comparisonMethod, flightDescription, flightRows, flightScopeLabels, flightScopes, flightSections,
  exampleForCard, flightRowEvidence, flightValue, outcomeDots, pairFlightRows, visibleFlightChartItems, type CardExample,
  type FlightChartBar, type FlightChartOrder, type FlightComparison, type FlightReport, type FlightRow, type FlightSection,
} from "@moonrakers/analytics-contract";
import { DashboardPanel } from "@/components/ui/DashboardPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { DecisionReport } from "./DecisionReport";
import { CoachExampleLink, FlightCardGallery } from "./FlightCardGallery";
import styles from "./FlightStatisticsView.module.css";

type Props = { report: FlightReport | null; comparison?: FlightComparison | null; examples?: CardExample[] | null; size: number | null; initialSection?: string | null };
const pageSize = 6;

function CardArt({ src, name, large = false }: { src: string; name: string; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className={styles.sample}>Art unavailable</span>;
  return <Image unoptimized src={large ? src : flightCardThumbnail(src)} alt={large ? name : ""} width={large ? 200 : 48} height={large ? 280 : 62}
    className={large ? styles.artLarge : styles.artThumb} onError={() => setFailed(true)} />;
}

function CardViewer({ art, name, onClose }: { art: string; name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={styles.viewer} aria-label={name + " card artwork"} onCancel={onClose}
    onClick={e => { if (e.target === ref.current) onClose(); }}>
    <div className={styles.viewerBody}>
      <div className={styles.viewerHeader}><h3>{name}</h3><button type="button" onClick={onClose} autoFocus>Close</button></div>
      <CardArt src={art} name={name} large />
    </div>
  </dialog>;
}

function Track({ bars, zero, start = 0 }: { bars: FlightChartBar[]; zero: number; start?: number }) {
  return <span className={styles.track} aria-hidden="true">
    {zero > 0 && <span className={styles.baseline} style={{ left: zero + "%" }} />}
    {bars.map((bar, index) => <span key={bar.label} data-series={start + index} className={styles.fill}
      style={{ left: bar.left + "%", width: bar.width + "%" }} />)}
  </span>;
}

function ReportChart({ section, rows, comparison, examples }: { section: FlightSection; rows: FlightRow[]; comparison?: FlightComparison | null; examples: CardExample[] | null }) {
  const choices = useMemo(() => flightChartChoices(section), [section]);
  const [choiceId, setChoiceId] = useState(choices[0]!.id);
  const [order, setOrder] = useState<FlightChartOrder>("report");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ art: string; name: string } | null>(null);
  const choice = choices.find(option => option.id === choiceId) ?? choices[0]!;
  const chart = useMemo(() => buildFlightChart(section, rows, choice), [section, rows, choice]);
  const items = useMemo(() => visibleFlightChartItems(chart, search, order), [chart, search, order]);
  const pairs = useMemo(() => {
    if (!comparison) return [];
    const visible = new Set(items.map(item => JSON.stringify([item.row.card, item.row.name])));
    return pairFlightRows(comparison, section).filter(pair => visible.has(pair.key));
  }, [comparison, items, section]);
  const shown = items.slice(0, limit);
  const note = flightChartNote(section, choice, items);
  const hasArtwork = shown.some(item => item.art);
  const noPublished = rows.length > 0 && chart.items.every(item => item.bars.every(bar => bar.value === null));
  return <>
    <div className={styles.controls}>
      <label>Chart measure<select className="select" value={choice.id} onChange={e => { setChoiceId(e.target.value); setLimit(pageSize); }}>
        {choices.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select></label>
      <label>Order<select className="select" value={order} onChange={e => { setOrder(e.target.value as FlightChartOrder); setLimit(pageSize); }}>
        {flightChartOrders.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
      </select></label>
      <label>Find a breakdown<input type="search" className="select" value={search} placeholder="Search by name"
        onChange={e => { setSearch(e.target.value); setLimit(pageSize); }} /></label>
    </div>
    <div className={styles.plot} role="region" aria-label={section.title + " chart"}>
      <div className={styles.plotHead}>
        <div className={styles.legend}>{chart.legends.map((label, i) =>
          <span key={label}><i className={styles.swatch} data-series={i} />{label}</span>)}</div>
        <span className={styles.count} aria-live="polite">{shown.length} of {items.length} breakdowns</span>
      </div>
      {note && <p className={styles.insight}>{note}</p>}
      {noPublished && !note && <p className={styles.notice}>This measure has no published value yet. Sample details are available for each breakdown.</p>}
      {shown.length > 0 && !noPublished && <div className={styles.axis} data-art={hasArtwork} aria-label="Chart scale">
        <span>{chart.low}</span>{chart.zero > 0 && <span>0</span>}<span>{chart.high}</span>
      </div>}
      {shown.map(item => {
        const open = expanded === item.key;
        const dots = section.columns[0]?.format === "correlation" && choice.id === "compare" ? outcomeDots(item.row) : null;
        const evidence = flightRowEvidence(item.row);
        const exampleCard = item.art && /\/(crew|parts|sorelia|actions)\//.test(item.art) ? item.art.split("/").pop()!.slice(0,-5) : null;
        const example = exampleCard ? exampleForCard(examples ?? [], exampleCard, section.id, item.row.cohort === "yours", choice.id) : undefined;
        return <div key={item.key} className={styles.row}><div className={styles.cardRow}>
          {item.art && <button type="button" className={styles.artButton} aria-label={"View artwork for " + item.title}
            onClick={() => setPreview({ art: item.art!, name: item.title })}>
            <CardArt src={item.art} name={item.title} /><span>View card</span>
          </button>}
          {!item.art && hasArtwork && <span className={styles.artSpace} aria-hidden="true" />}
          <button type="button" className={styles.rowToggle} aria-expanded={open}
            onClick={() => setExpanded(open ? null : item.key)}>
            <span className={styles.rowTop}><strong>{item.title}</strong>
              <span className={styles.values}>{item.bars.map((bar, i) => <span key={bar.label} data-series={i}>
                <span className="sr-only">{bar.label} </span>{bar.text}
              </span>)}</span><span className={styles.chevron} aria-hidden="true">{open ? "−" : "+"}</span>
            </span>
            {dots ? <><span className={styles.dotTrack} aria-hidden>
              {dots.first !== null && dots.second !== null && <b className={styles.dotLine} style={{left: Math.min(dots.first,dots.second)*100+"%", width: Math.abs(dots.first-dots.second)*100+"%"}} />}
              {[dots.first, dots.second].map((value, i) => value !== null && <i key={i} data-series={i} style={{left:value*100+"%"}} />)}
            </span><span className={styles.sample}>{dots.label}</span></> : !noPublished && <span className={styles.tracks}>
              {choice.stacked ? <Track bars={item.bars} zero={chart.zero} /> :
                item.bars.map((bar, i) => <Track key={bar.label} bars={[bar]} zero={chart.zero} start={i} />)}
            </span>}
            <span className={styles.sample}>{evidence ?? (section.sample + " · " + item.row.n.toLocaleString("en-US"))}</span>
          </button></div>
          {exampleCard && (open || example) && <CoachExampleLink example={example} unavailable={examples === null} />}
          {open && <div className={styles.details}><dl className={styles.metrics}>
            <div><dt>{section.sample}</dt><dd>{item.row.n}</dd></div>
            {section.columns.map((column, i) => <div key={column.label}><dt>{column.label}</dt><dd>{flightValue(item.row, column, i)}</dd></div>)}
          </dl></div>}
        </div>;
      })}
      {!items.length && <p className={styles.notice}>No breakdowns match your search. <button type="button" className={styles.textButton} onClick={() => setSearch("")}>Clear search</button></p>}
      {items.length > limit && <button type="button" className={styles.more} onClick={() => setLimit(limit + pageSize)}>Show {Math.min(pageSize, items.length - limit)} more</button>}
    </div>
    <details className={styles.disclosure}>
      <summary>All figures <span>{items.length} breakdowns</span></summary>
      <div className="table-scroll" role="region" aria-label={section.title + " data table"} tabIndex={0}>
        <table className="data-table"><thead><tr><th className="col-text" scope="col">Breakdown</th>
          {comparison && <th scope="col">Scope</th>}
          {section.columns.map(c => <th scope="col" key={c.label}>{c.label}</th>)}<th scope="col">{section.sample}</th>
        </tr></thead>{comparison ? pairs.map(pair => <tbody key={pair.key}>{flightScopes.map((scope, index) => {
          const row = pair[scope];
          return <tr key={scope}>
            {index === 0 && <th scope="rowgroup" className="col-text" rowSpan={2}>{pair.title}</th>}
            <th scope="row">{flightScopeLabels[scope]}</th>
            {section.columns.map((column, i) => <td key={column.label}>{row ? flightValue(row, column, i) : "—"}</td>)}
            <td>{row ? row.n : "No sample"}</td>
          </tr>;
        })}</tbody>) : <tbody>{items.map(item => <tr key={item.key}>
          <th scope="row" className="col-text"><span className={styles.tableName}>{item.art && <CardArt src={item.art} name={item.title} />}{item.title}</span></th>
          {section.columns.map((c, index) => <td key={c.label}>{flightValue(item.row, c, index)}</td>)}<td>{item.row.n}</td>
        </tr>)}</tbody>}</table>
      </div>
    </details>
    {preview && <CardViewer {...preview} onClose={() => setPreview(null)} />}
  </>;
}

export function FlightStatisticsView({ report, comparison, size, initialSection, examples = null }: Props) {
  const [selected, setSelected] = useState(initialSection || "crewMarket");
  const [showFilters, setShowFilters] = useState(false);
  const section = flightSections.find(item => item.id === selected) ?? flightSections.find(item => item.id === "crewMarket")!;
  const rows = useMemo(() => comparison ? comparisonChartRows(comparison, section) : report ? flightRows(report, section) : [],
    [comparison, report, section]);
  const benchmark = soreliaBenchmark(section.id, size);
  const soreliaPending = benchmark && !(report ?? comparison?.global)?.soreliaAvailable;
  function chooseStatistic(value: string) {
    setSelected(value);
    const url = new URL(window.location.href);
    url.searchParams.set("stat", value);
    window.history.replaceState(window.history.state, "", url);
  }
  return <section className={"view-stack " + styles.flightView} data-filters={showFilters}>
    <PageHeader title="Flight statistics" copy={comparison ? "Compare your results with all recorded Table games." : "Explore your most recent 100 saved human Table games."}
      eyebrow="Online games" meta={report ? flightCoverage(report) : undefined}
      actions={<><Link className="btn" href="/strategy-charts?chart=engine">Strategy charts</Link><Link className="btn" href="/card-rankings">Card Rankings</Link><Link className="btn" href="/app/game-coach">Game Coach</Link></>} />
    <DashboardPanel className={styles.filterPanel}>
      <div className={styles.groups} role="group" aria-label="Report category">{flightGroups.map(group =>
        <button type="button" key={group} aria-pressed={section.group === group}
          onClick={() => { if (section.group !== group) chooseStatistic(flightSections.find(s => s.group === group)!.id); }}>{group}</button>)}</div>
      <form className={styles.filters} method="get">
        <label>Statistic<select className="select" name="stat" value={section.id} onChange={e => chooseStatistic(e.target.value)}>
          {flightGroups.map(group => <optgroup key={group} label={group}>{flightSections.filter(s => s.group === group)
            .map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</optgroup>)}
        </select></label>
        <button type="button" className={"btn " + styles.mobileFilters} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>Filters</button>
        <label className={styles.secondary}>View<select className="select" name="view" defaultValue={comparison ? "compare" : "tables"} onChange={e => e.currentTarget.form?.requestSubmit()}>
          <option value="compare">Yours vs Global</option><option value="tables">Your tables</option>
        </select></label>
        <label className={styles.secondary}>Players at the table<select className="select" name="size" defaultValue={size ?? ""} onChange={e => e.currentTarget.form?.requestSubmit()}>
          <option value="">All sizes</option>{[2, 3, 4, 5].map(n => <option key={n} value={n}>{n} players</option>)}
        </select></label>
      </form>
      {comparison && <div className={styles.coverage}>{flightScopes.map(scope => <p key={scope}>
        <strong>{flightScopeLabels[scope]}</strong> · {flightCoverage(comparison[scope])}
      </p>)}</div>}
    </DashboardPanel>
    {benchmark && <DashboardPanel><h2>{benchmark.title}</h2><p>{benchmark.description}</p></DashboardPanel>}
    {section.group === "Cards" && <FlightCardGallery comparison={comparison} report={report} examples={examples} size={size} />}
    <DashboardPanel className={styles.report}>
      <h2>{section.title}</h2>
      {benchmark && <p className="muted">Recorded Table games</p>}
      {comparison && <p className={"muted " + styles.secondary}>{comparisonMethod(section)}</p>}
      {section.group === "Game review" && <Link className={styles.textButton} href={"/charts/radar?mode=flights"+(size?"&size="+size:"")}>Flight decision radar</Link>}
      <details className={styles.method + " " + styles.secondary}><summary>How this statistic is calculated</summary><p>{flightDescription(section, Boolean(comparison))}</p></details>
      {rows.length && section.group === "Game review" ? <DecisionReport key={section.id+"/"+size+"/"+Boolean(comparison)} section={section} rows={rows} comparing={Boolean(comparison)} /> : rows.length ? <ReportChart key={section.id + "/" + size + "/" + Boolean(comparison)} section={section} rows={rows} comparison={comparison} examples={examples} /> :
        <p className={styles.notice}>{soreliaPending ? "Recorded Soreila statistics will appear here when the database update is active." : !(report?.games ?? comparison?.global.games) ? "No saved online games match this table size." :
          section.group === "Game review" ? decisionEmpty(section.id) : section.id === "objectives" ? "No eligible verified draft observations for this view." : "No eligible observations for this statistic yet."}</p>}
    </DashboardPanel>
  </section>;
}
