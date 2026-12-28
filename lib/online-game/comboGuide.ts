import { ONLINE_TABLE_HOST } from "./onlineGameLink";
import { getOnlineComboSample } from "./onlineProfile";
import { supabase } from "@/lib/supabase";

export const comboOrigin = "https://" + ONLINE_TABLE_HOST;
export const comboGuideUrl = comboOrigin + "/combos?embed=1";

export function comboRequest(data: unknown): data is { type: string; id: string } {
  if (!data || typeof data !== "object" || !("type" in data) || !("id" in data)) return false;
  return data.type === "moonrakers.combo.request" && typeof data.id === "string" && /^[\w-]{1,64}$/.test(data.id);
}

export async function comboReply(id: string, profile: string | null) {
  let sample = null;
  if (profile) {
    try {
      const {data} = await supabase.auth.getSession();
      if (data.session?.user.id === profile) sample = await getOnlineComboSample(data.session.access_token);
    } catch {
      sample = {profile:true,requested:1,tables:[],failed:1};
    }
  }
  return {type:"moonrakers.combo.reply",id,sample};
}
