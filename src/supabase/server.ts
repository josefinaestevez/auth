import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireSupabaseConfig, type SupabaseConfig } from "../config";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers, backed by the
 * request's cookies. Uses the environment's settings unless `config` is given.
 */
export async function createServerClient(config?: SupabaseConfig) {
  const { url, key } = requireSupabaseConfig(config);
  const cookieStore = await cookies();

  return createSupabaseServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Components can't set cookies; the proxy refreshes the session instead.
        }
      },
    },
  });
}
