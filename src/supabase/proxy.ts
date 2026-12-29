import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig, type SupabaseConfig } from "../config";
import { resolveCookieOptions } from "../cookie-options";
import type { ServerClientOptions } from "./server";

/**
 * How long a request waits for Supabase. Without a limit, supabase-js retries a failing refresh for up to
 * 30 seconds, so an outage at Supabase would stall every page the proxy matches.
 */
const SESSION_DEADLINE_MS = 2500;

export interface UpdateSessionOptions {
  /** Supabase settings; defaults to the environment's. */
  config?: SupabaseConfig;
  /**
   * Passed to `@supabase/ssr`. Cookies are `Secure` unless you set `secure: false` (outside production, also
   * on plain http; see `resolveCookieOptions`).
   */
  cookieOptions?: ServerClientOptions["cookieOptions"];
}

/**
 * Refreshes the Supabase session for a request and returns the response to send on, with the
 * refreshed cookies set. Call it from the app's `proxy.ts` and return the
 * result, or copy its cookies onto the response you return instead.
 *
 * Server Components can't set cookies, so this is where an expired access token gets renewed.
 * It calls `getUser()`, which also verifies the session with Supabase, and ignores its result: a failed
 * refresh leaves the request signed out, and each route decides what to do about that. The app decides
 * which routes run this through its `matcher`; any route that reads the session on the server needs it.
 *
 * If Supabase doesn't answer within 2.5 seconds, the request goes on without the refresh. Its cookies
 * stay as they were, so a later request can try again.
 *
 * Without Supabase settings (no `config` and none in the environment) it passes the request through
 * untouched, so apps where accounts are optional keep working.
 */
export async function updateSession(request: NextRequest, options: UpdateSessionOptions = {}): Promise<NextResponse> {
  const config = options.config ?? getSupabaseConfig();
  let response = NextResponse.next({ request });
  if (!config) {
    warnUnconfigured();
    return response;
  }
  const { url, key } = config;
  // setAll can run more than once per request (a refresh, then chunk cleanup), so keep everything
  // it has set and replay it onto each new response.
  const setCookies: { name: string; value: string; cookieOptions: object }[] = [];
  const setHeaders: Record<string, string> = {};

  const supabase = createSupabaseServerClient(url, key, {
    cookieOptions: resolveCookieOptions(request.nextUrl, options.cookieOptions),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        // Later server code in this request sees the refreshed cookies; the browser gets them on the response.
        cookiesToSet.forEach(({ name, value, options: cookieOptions }) => {
          request.cookies.set(name, value);
          setCookies.push({ name, value, cookieOptions });
        });
        // Cache headers keep a CDN from storing a response that carries session cookies.
        Object.assign(setHeaders, headers);
        response = NextResponse.next({ request });
        setCookies.forEach(({ name, value, cookieOptions }) => response.cookies.set(name, value, cookieOptions));
        Object.entries(setHeaders).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  // Nothing may run between creating the client and getUser(): the refresh depends on it.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, SESSION_DEADLINE_MS);
  });
  try {
    await Promise.race([supabase.auth.getUser(), deadline]);
  } catch (error) {
    // Supabase returns the failures it expects; anything thrown must not take the page down with it.
    console.error("[@josefinaestevez/auth] updateSession: the session could not be refreshed.", error);
  } finally {
    clearTimeout(timer);
  }

  return response;
}

let warned = false;

/** Once per process: a deployment missing its settings should not stop refreshing sessions silently. */
function warnUnconfigured() {
  if (warned) return;
  warned = true;
  // An error in production, where a missing setting usually means a broken deployment.
  const log = process.env.NODE_ENV === "production" ? console.error : console.warn;
  log(
    "[@josefinaestevez/auth] updateSession: Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL and " +
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), so sessions are not refreshed. Ignore this if accounts are optional."
  );
}
