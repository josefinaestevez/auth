import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { requireSupabaseConfig, type SupabaseConfig } from "../config";

/**
 * Options for `@supabase/ssr`'s server client. `cookies` is managed here, so it can't be passed.
 */
export type ServerClientOptions = Omit<NonNullable<Parameters<typeof createSupabaseServerClient>[2]>, "cookies">;

/**
 * Supabase client for Server Components, Server Actions and Route Handlers, backed by the
 * request's cookies. Uses the environment's settings unless `config` is given.
 * `options` is passed to `@supabase/ssr`, for example `{ cookieOptions: authCookieOptions(url) }`.
 */
export async function createServerClient(config?: SupabaseConfig, options?: ServerClientOptions) {
  const { url, key } = requireSupabaseConfig(config);
  const cookieStore = await cookies();

  return createSupabaseServerClient(url, key, {
    ...options,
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
