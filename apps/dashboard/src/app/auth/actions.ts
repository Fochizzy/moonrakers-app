"use server";

import { redirect } from "next/navigation";

import { signOutCurrentSession } from "@/lib/auth/signOut";
import { signInHref } from "@/lib/auth/signInReasons";

/**
 * A Server Action rather than a GET route: Next only runs actions from POSTs
 * whose Origin matches the host, so a link or image on another site cannot
 * sign the visitor out.
 */
export async function signOutAction() {
  await signOutCurrentSession();
  redirect(signInHref("signed-out"));
}
