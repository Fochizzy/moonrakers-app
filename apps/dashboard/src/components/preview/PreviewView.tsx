"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import launchFleet from "../../../../../assets/launch-fleet.png";
import sideFleet from "../../../../../assets/launch-fleet-right.png";
import launchWakes from "../../../../../assets/launch-wakes.png";
import launchWordmark from "../../../../../assets/moonrakers-wordmark.png";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { DashboardPanel } from "@/components/ui/DashboardPanel";
import { FullAppLink } from "@/components/ui/FullAppLink";
import { FlightCardLinks } from "@/components/stats/FlightCardGallery";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { APP_ROUTES, companionHref } from "@/lib/companion";
import { ONLINE_TABLE_HOST } from "@/lib/online-game/onlineGameLink";
import { formatCount } from "@/lib/formatNumber";
import type { PreviewStatFamily } from "@/lib/preview/previewCatalog";
import { buildPreviewPages } from "@/lib/preview/previewPages";

import { BetaAccessDialog } from "./BetaAccessDialog";
import { ChartPreviewGallery } from "./ChartPreviewGallery";
import { GameEntryPreview } from "./GameEntryPreview";
import { PagesPreview } from "./PagesPreview";
import {
  PREVIEW_CREW,
  PREVIEW_GAME_COUNT,
  PREVIEW_LEAGUE_ROWS,
} from "./previewData";
import { StatsPreview } from "./StatsPreview";
import styles from "./PreviewView.module.css";

type PreviewSection = "charts" | "game" | "pages" | "stats";

/** Anchor for the hero's "Browse the preview" link and the sticky nav. */
const SECTIONS_ID = "preview-sections";

const GAME_ENTRY_NOTES: Array<{ copy: string; title: string }> = [
  {
    title: "Turn banner",
    copy: "Which round you are on and whose turn it is. The screen takes the active player's colour so the phone can sit in the middle of the table and still be read from any seat.",
  },
  {
    title: "Live standings",
    copy: "Prestige and score for every seat, re-sorted on each entry. Nobody has to keep a running total in their head.",
  },
  {
    title: "Direct prestige",
    copy: "The turn's own haul, plus whether the contract landed or failed. A failed contract costs score, so it is a deliberate tap rather than a side effect.",
  },
  {
    title: "Assists",
    copy: "Who helped this turn and how much prestige moved to them. This is the record the assist network and every support metric is built from.",
  },
  {
    title: "Objectives",
    copy: "Bonus prestige awarded to anyone at the table, not just the active player.",
  },
  {
    title: "End the turn",
    copy: "End Turn passes the phone to the next seat. Finish Game writes the result, and every chart updates from there.",
  },
];

export function PreviewView({
  chartCount,
  families,
  metricCount,
}: {
  chartCount: number;
  families: PreviewStatFamily[];
  metricCount: number;
}) {
  const [section, setSection] = useState<PreviewSection>("charts");
  const [betaOpen, setBetaOpen] = useState(false);

  /**
   * `hint` is what the section actually contains, so the reader picks a tab on
   * purpose rather than by guessing at a one-word label.
   */
  const sections: Array<{
    count: string;
    hint: string;
    key: PreviewSection;
    label: string;
  }> = [
    {
      key: "charts",
      label: "Charts",
      count: formatCount(chartCount),
      hint: "Render any chart in the catalog against this league's games.",
    },
    {
      key: "stats",
      label: "Statistics",
      count: formatCount(metricCount),
      hint: "League totals, the ratings table, and every metric the app publishes.",
    },
    {
      key: "pages",
      label: "Pages",
      count: formatCount(buildPreviewPages(families).length),
      hint: "What each page in the app is for and what is on it.",
    },
    {
      key: "game",
      label: "Game Entry",
      count: "Try it",
      hint: "The live scoring screen, opened on a real turn. The controls work.",
    },
  ];

  const activeSection = sections.find((entry) => entry.key === section);

  const crew = PREVIEW_LEAGUE_ROWS.map((row) => ({
    ...row,
    accent: PREVIEW_CREW.find((member) => member.id === row.id)?.accent,
  }));

  return (
    <div className="preview-shell">
      <header className="preview-topbar">
        <span className="preview-wordmark">Moonraker&rsquo;s Analytics</span>
        <span className="preview-badge">Preview</span>
        <span className="preview-topbar__note">No account needed</span>
        <div className="preview-topbar__actions">
          <Link className="btn" href="/auth">
            Sign in
          </Link>
          <Link className="btn btn--primary" href="/auth">
            Create account
          </Link>
        </div>
      </header>

      <main className="preview-main">
        <section aria-labelledby="preview-title" className={`preview-hero ${styles.hero}`}>
          <div className="preview-hero__lead">
            <h1 className="preview-hero__title" id="preview-title">Play Moonrakers online</h1>
            <p className="preview-hero__copy">
              Choose your expansions, invite friends by link or code, or play solo against the AI.
            </p>
            <p className="preview-hero__copy preview-hero__copy--sub">
              Connect your profile once per browser. Finished games and turn-by-turn stats are
              automatically added to your history.
            </p>
            <div className={styles.actions}>
              <a className={`btn btn--primary ${styles.launchGame}`} href={`https://${ONLINE_TABLE_HOST}/`}>
                <Image alt="" className={styles.launchWakes} src={launchWakes} width={64} height={33} unoptimized />
                <span className={styles.launchLabel}>
                  <Image alt="" className={styles.launchBrand} src={launchWordmark} width={152} height={17} unoptimized />
                  Launch Game
                </span>
                <picture className={styles.ships}>
                  <source media="(min-width: 768px)" srcSet={sideFleet.src} />
                  <Image alt="" className={styles.launchFleet} src={launchFleet} width={70} height={30} unoptimized />
                </picture>
              </a>
              <button className="btn" onClick={() => setBetaOpen(true)} type="button">Request Beta Access</button>
              <a className="term-link" href={companionHref()}>Open full app</a>
            </div>
            <p className="preview-hero__cta-note">Beta access is for the Android app on Google Play.</p>
          </div>
          <div className={styles.cardGuide}>
            <h2>Crew and ship parts</h2>
            <FlightCardLinks publicGuide showCardNames />
          </div>
        </section>

        <section aria-labelledby="online-stats-title" className={styles.onlineStats}>
          <div className={styles.sectionHead}>
            <div>
              <h2 id="online-stats-title">What your online game records</h2>
              <p>In the table lobby, choose <strong>Log Into Moonrakers Analytics</strong> and
                continue under your name. Each player connects their own account.</p>
            </div>
            <a className="term-link" href={companionHref(APP_ROUTES.connectOnline)}>Connect my profile</a>
          </div>
          <div className={styles.features}>
            <article>
              <h3>Missions and replays</h3>
              <p>See which contracts succeeded, who helped and how the crew split the rewards.
                Replay a finished game to watch the turn that changed the standings.</p>
              <div className={styles.gameLinks}>
                <a className="term-link" href={companionHref(APP_ROUTES.onlineData)}>Open online game data</a>
                <a className="term-link" href={companionHref(APP_ROUTES.aiCrewGames)}>AI crew games</a>
              </div>
            </article>
            <article>
              <h3>Your deck vs. global results</h3>
              <p>See which crew and ship parts you bought or traded out. Compare action supply,
                card draw and advanced cards in winning decks and successful missions.</p>
              <Link className="term-link" href="/flight-statistics">Explore flight statistics</Link>
            </article>
            <article>
              <h3>Game Coach</h3>
              <p>Review how you played a card or handled a contract. When a card has a recorded
                example in your games, open that turn to see the decision in context.</p>
              <a className="term-link" href={companionHref(APP_ROUTES.gameCoach)}>Open Game Coach</a>
            </article>
          </div>
        </section>

        <section aria-labelledby="sample-league-title" className={styles.sample}>
          <div className={styles.sectionHead}>
            <div>
              <h2 id="sample-league-title">Explore the sample league</h2>
              <p>Try the charts, statistics and in-person scoreboard with real tracked games.
                Players are published under aliases.</p>
            </div>
            <a className="term-link" href={`#${SECTIONS_ID}`}>Browse the preview</a>
          </div>
          <div className={styles.sampleData}>
            <dl className="preview-figures">
              <div className="preview-figure">
                <dt>Charts</dt>
                <dd>{formatCount(chartCount)}</dd>
              </div>
              <div className="preview-figure">
                <dt>Published metrics</dt>
                <dd>{formatCount(metricCount)}</dd>
              </div>
              <div className="preview-figure">
                <dt>Metric families</dt>
                <dd>{formatCount(families.length)}</dd>
              </div>
              <div className="preview-figure">
                <dt>Tracked games</dt>
                <dd>{formatCount(PREVIEW_GAME_COUNT)}</dd>
              </div>
            </dl>

            <div className="preview-hero__league">
              <p className="preview-hero__league-label">
                The league, by rating
              </p>
              <ul className="preview-crew" aria-label="The tracked league">
                {crew.map((member) => (
                  <li className="preview-crew__chip" key={member.id}>
                    <span
                      aria-hidden="true"
                      className="preview-crew__dot"
                      style={{ background: member.accent }}
                    />
                    <span className="preview-crew__name">{member.name}</span>
                    <span className="preview-crew__meta">
                      {formatCount(member.elo)} · {formatCount(member.games)}g
                    </span>
                  </li>
                ))}
              </ul>
              <p className="preview-hero__league-note">
                Each player is listed with their rating and games played.
              </p>
            </div>
          </div>
        </section>

        <div className="preview-nav-rail" id={SECTIONS_ID}>
          <nav aria-label="Preview sections" className="preview-nav">
            {sections.map((entry) => (
              <button
                aria-current={section === entry.key ? "true" : undefined}
                className="preview-nav__item"
                key={entry.key}
                onClick={() => setSection(entry.key)}
                title={entry.hint}
                type="button"
              >
                {entry.label}
                {entry.count ? (
                  <span className="preview-nav__count">{entry.count}</span>
                ) : null}
              </button>
            ))}
          </nav>
          {activeSection ? (
            <p className="preview-nav__hint">{activeSection.hint}</p>
          ) : null}
        </div>

        {section === "charts" ? <ChartPreviewGallery /> : null}
        {section === "stats" ? <StatsPreview families={families} /> : null}
        {section === "pages" ? <PagesPreview families={families} /> : null}

        {section === "game" ? (
          <div className="view-stack">
            <DashboardPanel padding="normal">
              <SectionHeading
                copy="The screen you actually spend the evening on, opened on a real turn: the 20th of the most recent four-player game. The controls work — press them. The standings run the same arithmetic the app does, so the numbers move exactly as they would at the table."
                eyebrow="Live · try it"
                title="Game entry"
              />

              <div className="preview-split">
                <div className="preview-phone-rail">
                  <div className="preview-phone">
                    <GameEntryPreview />
                  </div>
                  {/* The frame scrolls internally so the notes beside it are not
                      stranded against a screen three times their height. */}
                  <p className="preview-phone-note">
                    Scroll inside the frame to reach the assists, objectives and
                    End Turn controls.
                  </p>
                </div>

                <div className="preview-notes-column">
                  <h3 className="preview-notes-title">
                    What each part of the screen does
                  </h3>
                  <ol className="preview-notes">
                    {GAME_ENTRY_NOTES.map((note) => (
                      <li className="preview-note-item" key={note.title}>
                        <h4 className="preview-note-item__title">
                          {note.title}
                        </h4>
                        <p className="preview-note-item__copy">{note.copy}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </DashboardPanel>
          </div>
        ) : null}

        {/* Sits below whichever section is open, so every preview page ends on
            the same ask. */}
        <DashboardPanel padding="spacious" tone="accent">
          <div className="preview-cta">
            <div className="preview-cta__text">
              <h2 className="panel-title">Take Analytics to game night</h2>
              <p className="panel-copy">
                Score an in-person game with the web app, or request the Android beta
                using the email address on your Google Play account.
              </p>
            </div>
            <div className="preview-cta__actions">
              <FullAppLink />
              <button
                className="btn-beta"
                onClick={() => setBetaOpen(true)}
                type="button"
              >
                Request Beta Access
              </button>
              <Link className="btn" href="/auth">
                Sign in
              </Link>
            </div>
          </div>
        </DashboardPanel>
      </main>

      <SiteFooter />

      <BetaAccessDialog onClose={() => setBetaOpen(false)} open={betaOpen} />
    </div>
  );
}
