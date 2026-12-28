"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  cardDecision, cardDecisionLabel, cardExampleParams, cardObservationIndex, comparisonFields, comparisonValues,
  coverCards, exampleForCard, featuredFlightCards, flightCardById, flightCards, flightCardThumbnail,
  galleryCards, toggleFlightCard, type CardExample, type CardKind, type FlightCard, type FlightComparison, type FlightReport,
} from "@moonrakers/analytics-contract";
import styles from "./FlightStatisticsView.module.css";

export function FlightCardLinks({ publicGuide = false, showCardNames = false }: { publicGuide?: boolean; showCardNames?: boolean }) {
  return <><nav aria-label="Illustrated card statistics" className={styles.homeCards}>{coverCards.map(card =>
    <Link href={publicGuide ? "/card-guide?kind=" + (card.kind === "Crew" ? "crew" : "parts") :
      "/flight-statistics?stat=" + (card.kind === "Crew" ? "crewMarket" : "partMarket")} key={card.id}>
      <Image unoptimized src={flightCardThumbnail(card.art)} width={48} height={62} alt="" />
      <strong>{card.kind === "Crew" ? "Crew cards" : "Ship parts"}</strong>
      {showCardNames && <small>{card.name}</small>}
      <span aria-hidden>›</span>
    </Link>)}</nav><nav aria-label="Strategy guides" className="actions"><Link className="btn" href={publicGuide ? "/app/card-rankings" : "/card-rankings"}>Card Rankings</Link> <Link className="btn" href="/combos">Combos</Link></nav></>;
}

export function CoachExampleLink({ example, unavailable = false }: { example?: CardExample; unavailable?: boolean }) {
  if (!example) return <span className={styles.sample}>{unavailable ? "Recorded examples unavailable" : "No matching turn in your games"}</span>;
  return <Link className={styles.exampleLink} href={"/app/game-coach?" + new URLSearchParams(cardExampleParams(example))}>
    See an example <span>· Turn {example.turn} · {example.action}</span></Link>;
}

type Props = { comparison?: FlightComparison | null; report?: FlightReport | null; examples: CardExample[] | null; size: number | null; guideKind?: CardKind | "All" };
export function FlightCardGallery({ comparison, report, examples, size, guideKind }: Props) {
  const [scope, setScope] = useState<"global" | "yours">("global");
  const [open, setOpen] = useState(guideKind !== undefined);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<CardKind | "All">(guideKind ?? "All");
  const [limit, setLimit] = useState(8);
  const [ids, setIds] = useState<string[]>([]);
  const selected = ids.map(id => flightCardById.get(id)!);
  const index = useMemo(() => cardObservationIndex(comparison?.[scope] ?? report), [comparison, report, scope]);
  const cards = useMemo(() => galleryCards(index, open ? kind : "All", open ? query : ""), [index, kind, open, query]);
  const visible = open ? cards.slice(0, limit) : featuredFlightCards(cards);
  const label = comparison ? (scope === "global" ? "Global" : "Yours") : "Your tables";
  function select(card: FlightCard) {
    if (ids.length && !ids.includes(card.id)) setOpen(false);
    setIds(previous => toggleFlightCard(previous, card.id));
  }
  return <section className={styles.gallery} aria-label="Crew and ship-part gallery">
    <div className={styles.galleryHead}><h2>Compare cards</h2><span>{guideKind ? "89 crew · 129 ship parts" : label + " · " + (size ? size + " players" : "All table sizes")}</span></div>
    {!guideKind && visible.some(card => cardDecision(index.get(card.id)?.market)?.share != null) &&
      <div className={styles.marketKey}><span>Bought</span><span>Traded out</span></div>}
    {open && <div className={styles.browseFilters}>
      <label>Find a card<input type="search" className="select" value={query} onChange={e => { setQuery(e.target.value); setLimit(8); }} /></label>
      <label>Card type<select className="select" value={kind} onChange={e => { setKind(e.target.value as typeof kind); setLimit(8); }}>
        <option>All</option><option>Crew</option><option>Ship part</option></select></label>
    </div>}
    <div className={styles.galleryGrid}>{visible.map(card => {
      const row = index.get(card.id)?.market, decision = cardDecision(row);
      return <button type="button" key={card.id} aria-label={card.name + ", " + card.kind + ", compare card"}
        aria-pressed={ids.includes(card.id)} className={styles.galleryCard} onClick={() => select(card)}>
        <Image unoptimized loading="eager" src={flightCardThumbnail(card.art)} width={96} height={110} alt="" />
        <span className={styles.catalogKind}>{card.kind}{ids.includes(card.id) ? " · Selected" : ""}</span><strong>{card.name}</strong>
        {decision?.share != null && <span aria-hidden className={styles.miniTrack}><i style={{width: ((1 - decision.share) * 100) + "%"}} /></span>}
        <span className={styles.tileEvidence}>{guideKind ? card.cost : cardDecisionLabel(row)}</span>
      </button>;
    })}</div>
    {!visible.length && <p role="status">No cards match that search.</p>}
    <div className={styles.galleryActions}>
      <button className="btn" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close gallery" : "Browse all " + flightCards.length + " cards"}</button>
      {open && cards.length > limit && <button className="btn" type="button" onClick={() => setLimit(limit + 16)}>Show more cards</button>}
      {comparison && <label>Compare using <select aria-label="Card comparison scope" className="select" value={scope} onChange={e => setScope(e.target.value as typeof scope)}><option value="global">Global</option><option value="yours">Yours</option></select></label>}
    </div>
    {!selected.length ? <p className={styles.hint}>{guideKind ? "Select two pictures to compare costs and abilities." : "Select two pictures to compare their abilities and results."}</p> :
      <div className={styles.matchup} aria-live="polite">
        <div className={styles.galleryHead}><h3>{selected.length === 2 ? "Side-by-side comparison" : "Choose a second card"}</h3>
          <button type="button" className={styles.textButton} onClick={() => setIds([])}>Clear</button></div>
        <table aria-label="Selected card comparison"><thead><tr><th scope="col"><span className="sr-only">Measure</span></th>{selected.map(card =>
          <th scope="col" key={card.id}><a href={card.art} target="_blank" rel="noreferrer" aria-label={"View full picture of " + card.name}>
            <Image unoptimized src={flightCardThumbnail(card.art)} width={79} height={96} alt="" /></a><strong>{card.name}</strong></th>)}</tr></thead>
          <tbody>{(guideKind ? comparisonFields.slice(0,2) : comparisonFields).map((field, i) => <tr key={field}><th scope="row">{field}</th>{selected.map(card =>
            <td key={card.id}>{comparisonValues(card,index.get(card.id))[i]}</td>)}</tr>)}
            {!guideKind && <tr><th scope="row">Game Coach</th>{selected.map(card => <td key={card.id}><CoachExampleLink unavailable={examples === null}
              example={exampleForCard(examples ?? [], card.id, "catalog", Boolean(comparison && scope === "yours"))} /></td>)}</tr>}
          </tbody></table>
      </div>}
  </section>;
}
