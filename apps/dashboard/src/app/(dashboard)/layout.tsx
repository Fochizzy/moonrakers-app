import { DashboardSidebar } from "@/components/layout/DashboardSidebar";
import { DashboardTopbar } from "@/components/layout/DashboardTopbar";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { requireDashboardAccess } from "@/lib/auth/serverAccess";
import { loadFocusPlayerOptions } from "@/lib/data/loadFocusPlayerOptions";
import { resolvePlayerName } from "@/lib/playerName";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const { profile, supabase, userId } = await requireDashboardAccess();
  // The topbar chip and the focus dropdown sit side by side, so they have to
  // resolve the same person to the same name.
  const profileName = resolvePlayerName(profile, "Commander");
  const playerOptions = await loadFocusPlayerOptions(supabase);

  return (
    <div className="dashboard-shell">
      <div className="dashboard-sidebar-rail">
        <DashboardSidebar />
      </div>
      <div className="dashboard-main">
        <DashboardTopbar
          assignedCardArtIndex={profile?.assigned_card_art_index ?? null}
          favoriteColor={profile?.favorite_color ?? null}
          playerOptions={playerOptions}
          profileName={profileName}
          signedInPlayerId={userId}
        />
        <main className="dashboard-main-slot">{children}</main>
        <SiteFooter />
      </div>
    </div>
  );
}
