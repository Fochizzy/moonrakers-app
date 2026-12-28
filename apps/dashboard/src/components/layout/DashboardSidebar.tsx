"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import { FullAppLink } from "@/components/ui/FullAppLink";
import { SiteLink } from "@/components/ui/SiteLink";
import { APP_ROUTES, companionHref } from "@/lib/companion";

const navSections = [
  {
    title: "Command",
    items: [
      ["/", "Home"],
      ["/analytics", "Data"],
      ["/history", "History"],
    ],
  },
  {
    title: "Play",
    items: [
      [companionHref() + "?initialTab=game", "Live scoring"],
      [companionHref(APP_ROUTES.gameCoach), "Game Coach"],
      [companionHref(APP_ROUTES.connectOnline), "Play online"],
      [companionHref(APP_ROUTES.onlineGame), "Record an online game"],
    ],
  },
  {
    title: "Analytics",
    items: [
      ["/compare", "Compare"],
      ["/stats", "Stats"],
      ["/flight-statistics", "Flight statistics"],
      ["/card-rankings", "Card Rankings"],
      ["/combos", "Combos"],
      ["/charts", "Charts"],
      ["/insights", "Insights"],
      ["/elo", "ELO"],
      [companionHref(APP_ROUTES.quarterlyTrends), "Quarterly trends"],
      [companionHref(APP_ROUTES.pace), "Pace"],
      [companionHref(APP_ROUTES.onlineData), "Online game data"],
      [companionHref(APP_ROUTES.aiCrewGames), "AI crew games"],
    ],
  },
  {
    title: "Players",
    items: [
      ["/players", "Roster"],
      ["/player-profile", "Profiles"],
      ["/player-cards", "Player Cards"],
      ["/profile", "Your Profile"],
      [companionHref(APP_ROUTES.roster), "Account and groups"],
    ],
  },
  {
    title: "Reference",
    items: [
      ["/definitions", "Definitions"],
      [companionHref(APP_ROUTES.dataBackup), "Data backup"],
    ],
  },
] as const;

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

export function DashboardSidebar() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const searchParams = useSearchParams();
  const focusPlayerId = searchParams?.get("focusPlayerId")?.trim() || null;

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
        if (event.target instanceof Element && event.target.closest("a")) setMenuOpen(false);
      }}>
        {navSections.map((section) => (
          <div className="sidebar__group" key={section.title}>
            <p className="sidebar__group-label">{section.title}</p>
            <ul className="sidebar__list">
              {section.items.map(([href, label]) => {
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
              })}
            </ul>
          </div>
        ))}
      </nav>

      <p className="sidebar__foot" style={{ margin: 0 }}>
        Moonrakers board game companion
      </p>
    </aside>
  );
}
