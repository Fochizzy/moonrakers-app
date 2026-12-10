import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { createServerSupabaseClient } from "../supabase/server";
import { isProfileComplete, normalizeDashboardProfile } from "./profileReadiness";
import { signInHref, signInReasonForCookies } from "./signInReasons";

/**
 * Where to send a visitor who has no usable session. Read before any Supabase
 * call: a failed refresh can clear the session cookies, and then an expired
 * session would look like a visitor who never signed in.
 */
export async function resolveSignedOutHref() {
  const cookieStore = await cookies();
  return signInHref(
    signInReasonForCookies(cookieStore.getAll().map(({ name }) => name)),
  );
}

export async function requireDashboardAccess() {
  const signedOutHref = await resolveSignedOutHref();
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims?.sub) {
    redirect(signedOutHref);
  }

  const { data: profileRow, error: profileError } = await supabase
    .from("profiles")
    .select("id, player_name, display_name, favorite_color, assigned_card_art_index")
    .eq("id", claims.sub)
    .maybeSingle();

  if (profileError) {
    throw profileError;
  }

  const profile = normalizeDashboardProfile(profileRow);
  if (!isProfileComplete(profile)) {
    redirect("/onboarding");
  }

  return { supabase, userId: claims.sub, profile };
}
