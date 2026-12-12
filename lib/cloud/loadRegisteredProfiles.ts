import { supabase } from "@/lib/supabase";
import { normalizeRegisteredProfiles } from "./normalizeRegisteredProfiles";
import { isDeletedAtColumnMissingError } from "./profileSoftDeleteCompat";

function isPasscodeDirectoryUnavailableError(error: unknown) {
  const code = String(
    (error as { code?: unknown } | null | undefined)?.code ?? "",
  ).toUpperCase();
  const message = String(
    (error as { message?: unknown } | null | undefined)?.message ?? error ?? "",
  ).toLowerCase();

  return (
    code === "42501" ||
    code === "42883" ||
    code === "PGRST202" ||
    message.includes("permission denied for function list_passcode_protected_profiles") ||
    (message.includes("list_passcode_protected_profiles") &&
      (message.includes("does not exist") || message.includes("schema cache")))
  );
}

// Ids of the profiles that have a passcode. Only signed-in users may read them
// (EXECUTE is granted to authenticated, not anon), so with no session the call
// could only come back 401 and every profile would show no passcode anyway:
// skip it. A session that lapses between the check and the call still lands in
// isPasscodeDirectoryUnavailableError.
async function loadPasscodeProtectedProfileIds(): Promise<Set<string>> {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    return new Set();
  }

  const { data, error } = await supabase.rpc("list_passcode_protected_profiles");
  if (error) {
    if (isPasscodeDirectoryUnavailableError(error)) {
      return new Set();
    }
    throw error;
  }

  return new Set(
    (Array.isArray(data) ? data : []).map((row) =>
      String((row as { profile_id?: unknown })?.profile_id ?? "").trim(),
    ),
  );
}

export async function loadRegisteredProfiles() {
  let { data, error } = await supabase
    .from("profiles")
    .select("id, player_name, display_name, favorite_color, assigned_card_art_index, is_guest")
    .is("deleted_at", null)
    .order("player_name", { ascending: true });

  if (isDeletedAtColumnMissingError(error)) {
    ({ data, error } = await supabase
      .from("profiles")
      .select("id, player_name, display_name, favorite_color, assigned_card_art_index, is_guest")
      .order("player_name", { ascending: true }));
  }

  if (error) {
    throw error;
  }

  const protectedProfileIds = await loadPasscodeProtectedProfileIds();

  return normalizeRegisteredProfiles(
    (data ?? []).map((row) => ({
      ...row,
      has_passcode: protectedProfileIds.has(String(row.id ?? "").trim()),
    })),
  );
}
