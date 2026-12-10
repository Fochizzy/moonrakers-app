import { AuthPanel } from "@/components/auth/AuthPanel";
import { SiteFooter } from "@/components/layout/SiteFooter";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const { reason } = await searchParams;
  const arrivalReason = Array.isArray(reason) ? reason[0] : reason;

  return (
    <div className="centered-shell">
      <main className="centered-shell__body">
        <AuthPanel key={arrivalReason} arrivalReason={arrivalReason} />
      </main>
      <SiteFooter />
    </div>
  );
}
