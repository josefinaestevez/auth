import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig, type SupabaseConfig } from "../config";
import { resolveCookieOptions } from "../cookie-options";
import { safeRedirectPath } from "../safe-redirect";
import type { ServerClientOptions } from "./server";

type CookieOptions = ServerClientOptions["cookieOptions"];

export interface AuthCallbackOptions {
  /** Where to go after sign-in when `next` is missing or unsafe. Default `/`. */
  fallbackPath?: string;
  /**
   * Where to go when the code is missing or the exchange fails. Default `/?auth_error=1`. A function gets the
   * `next` path, already checked with `safeRedirectPath` ("/" when it is missing or unsafe), so the error can
   * show where the sign-in started. Return a path of your own site.
   */
  errorPath?: string | ((next: string) => string);
  /**
   * Cookie options, or a function of the request URL. Cookies are `Secure` unless you set `secure: false`
   * (outside production, also on plain http; see `resolveCookieOptions`).
   */
  cookieOptions?: CookieOptions | ((url: URL) => CookieOptions);
  /** Supabase settings; defaults to the environment's. Pass null when the app finds them missing or invalid. */
  config?: SupabaseConfig | null;
}

/**
 * Returns a `GET` route handler for the auth callback (`app/auth/callback/route.ts`): it exchanges the
 * `code` query parameter for a session and redirects to the same-origin path in `next`.
 *
 * - The redirect is a 303 with a relative `Location`, so the browser stays on the origin that holds the
 *   PKCE cookie.
 * - A missing code, missing settings or a failed exchange redirects to `errorPath` without saying why.
 * - The response is `Cache-Control: private, no-store` and `Referrer-Policy: no-referrer`, since its
 *   URL carries a one-time code.
 */
export function createAuthCallbackHandler(options: AuthCallbackOptions = {}) {
  const { fallbackPath = "/", errorPath = "/?auth_error=1" } = options;

  return async function GET(request: NextRequest): Promise<NextResponse> {
    // Collects what the exchange sets; only sent on success, so a failed exchange never sets cookies.
    const exchanged = new NextResponse(null, { status: 303 });
    const code = request.nextUrl.searchParams.get("code");
    const config = options.config === undefined ? getSupabaseConfig() : options.config;
    let success = false;

    if (code && config) {
      const custom =
        typeof options.cookieOptions === "function" ? options.cookieOptions(request.nextUrl) : options.cookieOptions;
      const cookieOptions = resolveCookieOptions(request.nextUrl, custom);
      const supabase = createSupabaseServerClient(config.url, config.key, {
        cookieOptions,
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(cookiesToSet, headers) {
            cookiesToSet.forEach(({ name, value, options: cookie }) => exchanged.cookies.set(name, value, cookie));
            Object.entries(headers ?? {}).forEach(([name, value]) => exchanged.headers.set(name, value));
          },
        },
      });

      try {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        success = !error;
      } catch {
        // The app shows its own message for errorPath; the reason stays out of the URL.
      }
    }

    // `safeRedirectPath` answers "/" for anything unsafe, so only an explicit "/" is kept as written.
    const rawNext = request.nextUrl.searchParams.get("next");
    const next = safeRedirectPath(rawNext);
    const response = success ? exchanged : new NextResponse(null, { status: 303 });
    const signedInPath = next === "/" && rawNext !== "/" ? fallbackPath : next;
    const failedPath = () => (typeof errorPath === "function" ? errorPath(next) : errorPath);
    response.headers.set("Location", success ? signedInPath : failedPath());
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  };
}
