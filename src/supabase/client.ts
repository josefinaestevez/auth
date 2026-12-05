import { createBrowserClient as createSupabaseBrowserClient } from "@supabase/ssr";
import { requireSupabaseConfig, type SupabaseConfig } from "../config";

/** Supabase client for Client Components. Uses the environment's settings unless `config` is given. */
export function createBrowserClient(config?: SupabaseConfig) {
  const { url, key } = requireSupabaseConfig(config);
  return createSupabaseBrowserClient(url, key);
}
