import { NextResponse } from "next/server";

import {
  isProfileComplete,
  normalizeDashboardProfile,
} from "@/lib/auth/profileReadiness";
import { safeNextPath } from "@/lib/auth/safeNextPath";
import { resolveSignedOutHref } from "@/lib/auth/serverAccess";
import { signInHref } from "@/lib/auth/signInReasons";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const type = url.searchParams.get("type");
  const next = safeNextPath(url.searchParams.get("next"));
  const signedOutHref = await resolveSignedOutHref();

  const supabase = await createServerSupabaseClient();

  let exchanged = false;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    exchanged = !error;
  }

  if (type === "recovery") {
    // The reset form updates the password of the session this exchange just
    // created. A missing, expired or reused code (or one opened in a browser
    // that never asked for it, so it has no PKCE verifier) leaves nothing to
    // update, so ask for a fresh link instead.
    return redirectTo(
      exchanged ? "/auth/reset" : signInHref("recovery-expired"),
      url,
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.id) {
    return redirectTo(signedOutHref, url);
  }

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("id, player_name, display_name, favorite_color, assigned_card_art_index")
    .eq("id", user.id)
    .maybeSingle();

  const profile = normalizeDashboardProfile(profileRow);

  return redirectTo(isProfileComplete(profile) ? next : "/onboarding", url);
}

function redirectTo(path: string, requestUrl: URL) {
  return NextResponse.redirect(new URL(path, requestUrl.origin));
}
