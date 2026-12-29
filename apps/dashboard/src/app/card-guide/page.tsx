import Link from "next/link";
import { FlightCardGallery } from "@/components/stats/FlightCardGallery";
import { FullAppLink } from "@/components/ui/FullAppLink";

export const metadata = { title: "Crew and ship parts · Moonrakers" };

export default async function CardGuidePage({ searchParams }: {searchParams: Promise<{kind?: string}>}) {
  const {kind} = await searchParams;
  return <main className="preview-main view-stack">
    <header className="page-header"><h1 className="page-header__title">Crew and ship parts</h1><FullAppLink /></header>
    <nav aria-label="Card guides"><Link className="btn" href="/app/card-rankings">Card Rankings</Link> <Link className="btn" href="/combos">Combos</Link> <Link className="btn" href="/sorelia">Sorelia statistics</Link></nav>
    <FlightCardGallery guideKind={kind === "crew" ? "Crew" : kind === "parts" ? "Ship part" : "All"} examples={null} size={null} />
    <Link className="btn" href="/auth?next=%2Fflight-statistics">Sign in for card statistics</Link>
  </main>;
}
