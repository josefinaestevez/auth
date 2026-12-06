import { createBrowserClient as createSupabaseBrowserClient } from "@supabase/ssr";
import { requireSupabaseConfig, type SupabaseConfig } from "../config";

/**
 * Options for `@supabase/ssr`'s browser client (cookie options, `auth` settings and so on). The last
 * overload is the deprecated one that requires `cookies`, so it is left out; the browser manages cookies itself.
 */
export type BrowserClientOptions = Omit<NonNullable<Parameters<typeof createSupabaseBrowserClient>[2]>, "cookies">;

/**
 * Supabase client for Client Components. Uses the environment's settings unless `config` is given.
 * `options` is passed to `@supabase/ssr` as is, for example `{ cookieOptions: authCookieOptions(location) }`.
 */
export function createBrowserClient(config?: SupabaseConfig, options?: BrowserClientOptions) {
  const { url, key } = requireSupabaseConfig(config);
  return createSupabaseBrowserClient(url, key, options);
}
