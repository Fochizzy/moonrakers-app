import { cookies } from "next/headers";

import { createServerSupabaseClient } from "../supabase/server";
import { isSupabaseSessionCookie } from "./signInReasons";

/**
 * Ends this browser's session. `scope: "local"` revokes only this session's
 * refresh token. The default, "global", would also sign the player out of the
 * mobile app on every device.
 */
export async function signOutCurrentSession() {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });

  if (!error) {
    return;
  }

  // auth-js keeps the session when the revoke call fails for any reason other
  // than 401/403/404 (a network error, an outage). A sign-out button that
  // leaves the visitor signed in is worse than a refresh token that lives on
  // until it expires, so drop the cookies here. @supabase/ssr writes them at
  // path "/", and a delete without that path would miss them on nested routes.
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (isSupabaseSessionCookie(name)) {
      cookieStore.delete({ name, path: "/" });
    }
  }
}
