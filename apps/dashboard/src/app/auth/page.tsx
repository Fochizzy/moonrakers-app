import { AuthPanel } from "@/components/auth/AuthPanel";
import { SiteFooter } from "@/components/layout/SiteFooter";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[]; mode?: string | string[] }>;
}) {
  const { reason, mode } = await searchParams;
  const arrivalReason =
    (Array.isArray(reason) ? reason[0] : reason) ??
    (Array.isArray(mode) ? mode[0] : mode);

  return (
    <div className="centered-shell">
      <main className="centered-shell__body">
        <AuthPanel key={arrivalReason} arrivalReason={arrivalReason} />
      </main>
      <SiteFooter />
    </div>
  );
}
