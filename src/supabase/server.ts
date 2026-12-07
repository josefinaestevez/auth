import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { requireSupabaseConfig, type SupabaseConfig } from "../config";
import { resolveCookieOptions } from "../cookie-options";

/**
 * Options for `@supabase/ssr`'s server client. `cookies` is managed here, so it can't be passed.
 */
export type ServerClientOptions = Omit<NonNullable<Parameters<typeof createSupabaseServerClient>[2]>, "cookies">;

/**
 * Supabase client for Server Components, Server Actions and Route Handlers, backed by the
 * request's cookies. Uses the environment's settings unless `config` is given.
 * `options` is passed to `@supabase/ssr`; cookies are `Secure` unless `options.cookieOptions` sets
 * `secure: false` (outside production, also on plain http; see `resolveCookieOptions`).
 */
export async function createServerClient(config?: SupabaseConfig, options?: ServerClientOptions) {
  const { url, key } = requireSupabaseConfig(config);
  const cookieStore = await cookies();

  return createSupabaseServerClient(url, key, {
    ...options,
    cookieOptions: resolveCookieOptions(await requestProtocol(), options?.cookieOptions),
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

/**
 * The request's protocol, from the `X-Forwarded-Proto` header Next.js forwards. Only read outside
 * production (production is always `Secure`), so a missing header counts as plain http, as local
 * development usually is.
 */
async function requestProtocol(): Promise<Pick<URL, "protocol">> {
  const forwarded = (await headers()).get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return { protocol: forwarded ? `${forwarded}:` : "http:" };
}
