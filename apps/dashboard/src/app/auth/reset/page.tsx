import { redirect } from "next/navigation";

import { ResetPasswordPanel } from "@/components/auth/ResetPasswordPanel";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { signInHref } from "@/lib/auth/signInReasons";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export default async function ResetPasswordPage() {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  // The recovery callback only sends people here after it has created a
  // session. Without one there is no account to set a password on.
  if (error || !claims?.sub) {
    redirect(signInHref("recovery-expired"));
  }

  return (
    <div className="centered-shell">
      <main className="centered-shell__body">
        <ResetPasswordPanel email={claims.email ?? null} />
      </main>
      <SiteFooter />
    </div>
  );
}
