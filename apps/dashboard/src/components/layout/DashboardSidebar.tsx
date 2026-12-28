"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import { FullAppLink } from "@/components/ui/FullAppLink";
import { SiteLink } from "@/components/ui/SiteLink";
import { APP_ROUTES, companionHref } from "@/lib/companion";

type NavItem = { href: string; label: string; also?: string };

/** The jobs people open the site for. These never collapse. */
const mainItems: NavItem[] = [
  { href: "/", label: "Home" },
  { href: companionHref() + "?initialTab=game", label: "Score a game", also: "live scoring track start" },
  { href: companionHref(APP_ROUTES.connectOnline), label: "Play online", also: "table" },
  { href: "/history", label: "Past games", also: "history results summary" },
  { href: companionHref(APP_ROUTES.gameCoach), label: "Game Coach", also: "review deck timeline" },
];

/** Everything else, grouped by the question it answers. */
const navSections: { title: string; items: NavItem[] }[] = [
  {
    title: "Cards and strategy",
    items: [
      { href: "/card-rankings", label: "Card Rankings", also: "tier grade crew ship parts" },
      { href: "/strategy-charts", label: "Strategy charts", also: "armory contracts heatmap missions" },
      { href: "/combos", label: "Combos", also: "combinations" },
      { href: "/flight-statistics", label: "Flight statistics", also: "missions" },
    ],
  },
  {
    title: "Player stats",
    items: [
      { href: "/stats", label: "Stats" },
      { href: "/compare", label: "Compare players" },
      { href: "/elo", label: "ELO ratings", also: "rank leaderboard" },
      { href: "/insights", label: "Insights" },
      { href: "/charts", label: "Charts", also: "radar graphs" },
      { href: "/analytics", label: "Data overview", also: "analytics" },
      { href: companionHref(APP_ROUTES.quarterlyTrends), label: "Quarterly trends" },
      { href: companionHref(APP_ROUTES.pace), label: "Game pace" },
    ],
  },
  {
    title: "Online games",
    items: [
      { href: companionHref(APP_ROUTES.onlineGame), label: "Record an online game" },
      { href: companionHref(APP_ROUTES.onlineData), label: "Online game data" },
      { href: companionHref(APP_ROUTES.aiCrewGames), label: "AI crew games", also: "bots computer" },
    ],
  },
  {
    title: "Players and account",
    items: [
      { href: "/profile", label: "Your profile" },
      { href: "/players", label: "All players", also: "roster" },
      { href: "/player-profile", label: "Player profiles" },
      { href: "/player-cards", label: "Player cards" },
      { href: companionHref(APP_ROUTES.roster), label: "Account and groups" },
    ],
  },
  {
    title: "Help and backup",
    items: [
      { href: "/definitions", label: "Definitions", also: "glossary terms help" },
      { href: companionHref(APP_ROUTES.dataBackup), label: "Data backup", also: "export" },
    ],
  },
];

/**
 * Routes that actually read `?focusPlayerId`. Appending it everywhere made the
 * topbar selector look broken on the pages that ignore it, and left a stale id
 * in the URL of pages it means nothing to.
 */
const FOCUS_AWARE_ROUTES = new Set([
  "/",
  "/analytics",
  "/charts",
  "/compare",
  "/elo",
  "/insights",
  "/player-cards",
  "/profile",
  "/stats",
]);

/** `/` prefixes every route, so it only counts as active on an exact match. */
function isNavItemActive(href: string, pathname: string | null) {
  if (!pathname) {
    return false;
  }

  // A game summary and its turn history live beside the History route.
  if (href === "/history" && /^\/(summary|game-trends)\/[^/]+/.test(pathname)) {
    return true;
  }

  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

function matches(item: NavItem, search: string) {
  return `${item.label} ${item.also ?? ""}`.toLowerCase().includes(search);
}

export function DashboardSidebar() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  // A group follows the current page until someone opens or closes it by hand.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const menuButton = useRef<HTMLButtonElement>(null);
  const searchParams = useSearchParams();
  const focusPlayerId = searchParams?.get("focusPlayerId")?.trim() || null;
  const query = search.trim().toLowerCase();
  const inGroup = navSections.some((section) =>
    section.items.some((item) => isNavItemActive(item.href, pathname)),
  );
  const found = [...mainItems, ...navSections.flatMap((section) => section.items)].filter(
    (item) => matches(item, query),
  );

  function renderItem({ href, label }: NavItem) {
    const active = isNavItemActive(href, pathname);
    const routeHref =
      focusPlayerId && FOCUS_AWARE_ROUTES.has(href)
        ? `${href}?focusPlayerId=${encodeURIComponent(focusPlayerId)}`
        : href;

    return (
      <li key={href}>
        <SiteLink
          aria-current={active ? "page" : undefined}
          className="sidebar__link"
          href={routeHref}
        >
          {label}
        </SiteLink>
      </li>
    );
  }

  return (
    <aside className="sidebar" data-menu-open={menuOpen} onKeyDown={event => {
      if (event.key === "Escape" && menuOpen) {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    }}>
      <div className="sidebar__brand">
        <p className="eyebrow" style={{ margin: 0 }}>
          Fleet Intel
        </p>
        <h1 className="sidebar__wordmark">Moonrakers</h1>
      </div>

      <FullAppLink />
      <button type="button" className="btn sidebar__menu" ref={menuButton} aria-expanded={menuOpen}
        aria-controls="primary-navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? "Close menu" : "Menu"}</button>

      <nav id="primary-navigation" aria-label="Primary" className="sidebar__nav" onClick={event => {
        if (event.target instanceof Element && event.target.closest("a")) {
          setMenuOpen(false);
          setSearch("");
        }
      }}>
        <input
          aria-label="Find a page"
          className="input sidebar__search"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Find a page"
          type="search"
          value={search}
        />
        {query ? (
          <>
            <ul className="sidebar__list" aria-label="Matching pages">{found.map(renderItem)}</ul>
            <p className="sidebar__none" role="status">
              {found.length ? "" : "No page matches that search."}
            </p>
          </>
        ) : (
          <>
            <ul className="sidebar__list sidebar__list--main">{mainItems.map(renderItem)}</ul>
            {navSections.map((section, index) => {
              const current = section.items.some((item) => isNavItemActive(item.href, pathname));
              // With no group in use, the first one shows what the headings hold.
              const open = toggled[section.title] ?? (current || (!inGroup && index === 0));
              const id = `nav-${section.title.toLowerCase().replaceAll(" ", "-")}`;

              return (
                <div className="sidebar__group" key={section.title}>
                  <button
                    aria-controls={id}
                    aria-expanded={open}
                    className="sidebar__toggle"
                    onClick={() => setToggled({ ...toggled, [section.title]: !open })}
                    type="button"
                  >
                    {section.title}
                    <span aria-hidden="true">{open ? "−" : "+"}</span>
                  </button>
                  <ul className="sidebar__list" hidden={!open} id={id}>
                    {section.items.map(renderItem)}
                  </ul>
                </div>
              );
            })}
          </>
        )}
      </nav>

      <p className="sidebar__foot" style={{ margin: 0 }}>
        Moonrakers board game companion
      </p>
    </aside>
  );
}
