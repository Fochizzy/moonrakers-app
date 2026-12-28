import { AuthPanel } from "@/components/auth/AuthPanel";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { safeNextPath } from "@/lib/auth/safeNextPath";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[]; next?: string | string[] }>;
}) {
  const { reason, next } = await searchParams;
  const arrivalReason = Array.isArray(reason) ? reason[0] : reason;
  const returnTo = safeNextPath(Array.isArray(next) ? next[0] : next);

  return (
    <div className="centered-shell">
      <main className="centered-shell__body">
        <AuthPanel key={arrivalReason} arrivalReason={arrivalReason} returnTo={returnTo} />
      </main>
      <SiteFooter />
    </div>
  );
}
