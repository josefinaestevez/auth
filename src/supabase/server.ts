import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { requireSupabaseConfig, type SupabaseConfig } from "../config";
import { authCookieOptions } from "../cookie-options";

/**
 * Options for `@supabase/ssr`'s server client. `cookies` is managed here, so it can't be passed.
 */
export type ServerClientOptions = Omit<NonNullable<Parameters<typeof createSupabaseServerClient>[2]>, "cookies">;

/**
 * Supabase client for Server Components, Server Actions and Route Handlers, backed by the
 * request's cookies. Uses the environment's settings unless `config` is given.
 * `options` is passed to `@supabase/ssr`; `options.cookieOptions` is merged over `authCookieOptions` for
 * the request's host, so cookies stay `Secure` (except on plain-http localhost) unless you set `secure`.
 */
export async function createServerClient(config?: SupabaseConfig, options?: ServerClientOptions) {
  const { url, key } = requireSupabaseConfig(config);
  const cookieStore = await cookies();

  return createSupabaseServerClient(url, key, {
    ...options,
    cookieOptions: { ...authCookieOptions(await requestOrigin()), ...options?.cookieOptions },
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
 * The request's protocol and hostname, from the headers Next.js forwards. Only used to relax `Secure` on
 * plain-http loopback: a missing or unknown protocol counts as https, except on a loopback host (local
 * `next dev` may not send `x-forwarded-proto`). A forged loopback Host only affects the forger's own cookies.
 */
async function requestOrigin(): Promise<Pick<URL, "protocol" | "hostname">> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0]!.trim();
  // Drop the port: "localhost:3000" -> "localhost", "[::1]:3000" -> "[::1]".
  const hostname = host.replace(/:\d+$/, "");
  const forwarded = h.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const loopback = authCookieOptions({ protocol: "http:", hostname }).secure === false;
  const protocol = forwarded ? `${forwarded}:` : loopback ? "http:" : "https:";
  return { protocol, hostname };
}
