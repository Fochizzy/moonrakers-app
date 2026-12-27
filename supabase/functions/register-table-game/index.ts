import { registerTableGame } from "./handler.ts";

// Both request types are authenticated inside the handler. The server-only
// key is used solely for the final registration RPC.
Deno.serve((req) => registerTableGame(req, {
  url: Deno.env.get("SUPABASE_URL") ?? "",
  anonKey: Deno.env.get("SUPABASE_ANON_KEY") ?? "",
  serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
}, fetch));
