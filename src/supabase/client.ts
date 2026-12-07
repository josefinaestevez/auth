import { createBrowserClient as createSupabaseBrowserClient } from "@supabase/ssr";
import { requireSupabaseConfig, type SupabaseConfig } from "../config";
import { authCookieOptions } from "../cookie-options";

/**
 * Options for `@supabase/ssr`'s browser client (cookie options, `auth` settings and so on). The last
 * overload is the deprecated one that requires `cookies`, so it is left out; the browser manages cookies itself.
 */
export type BrowserClientOptions = Omit<NonNullable<Parameters<typeof createSupabaseBrowserClient>[2]>, "cookies">;

/**
 * Supabase client for Client Components. Uses the environment's settings unless `config` is given.
 * `options` is passed to `@supabase/ssr`. In the browser, `options.cookieOptions` is merged over
 * `authCookieOptions(window.location)`, so cookies stay `Secure` (except on plain-http localhost) unless
 * you set `secure` yourself.
 */
export function createBrowserClient(config?: SupabaseConfig, options?: BrowserClientOptions) {
  const { url, key } = requireSupabaseConfig(config);
  if (typeof window === "undefined") return createSupabaseBrowserClient(url, key, options);
  return createSupabaseBrowserClient(url, key, {
    ...options,
    cookieOptions: { ...authCookieOptions(window.location), ...options?.cookieOptions },
  });
}
