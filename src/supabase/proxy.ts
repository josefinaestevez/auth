import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { requireSupabaseConfig, type SupabaseConfig } from "../config";
import type { ServerClientOptions } from "./server";

export interface UpdateSessionOptions {
  /** Supabase settings; defaults to the environment's. */
  config?: SupabaseConfig;
  /** Passed to `@supabase/ssr`, for example `authCookieOptions(request.nextUrl)`. */
  cookieOptions?: ServerClientOptions["cookieOptions"];
}

/**
 * Refreshes the Supabase session for a request and returns the response to send on, with the
 * refreshed cookies set. Call it from the app's `proxy.ts` (`middleware.ts` before Next.js 16) and
 * return the result, or copy its cookies onto the response you return instead.
 *
 * Server Components can't set cookies, so this is where an expired access token gets renewed.
 * It calls `getUser()`, which also verifies the session with Supabase, and ignores its result: a failed
 * refresh leaves the request signed out, and each route decides what to do about that. The app decides
 * which routes run this through its `matcher`; any route that reads the session on the server needs it.
 */
export async function updateSession(request: NextRequest, options: UpdateSessionOptions = {}): Promise<NextResponse> {
  const { url, key } = requireSupabaseConfig(options.config);
  let response = NextResponse.next({ request });
  // setAll can run more than once per request (a refresh, then chunk cleanup), so keep everything
  // it has set and replay it onto each new response.
  const setCookies: { name: string; value: string; cookieOptions: object }[] = [];
  const setHeaders: Record<string, string> = {};

  const supabase = createSupabaseServerClient(url, key, {
    cookieOptions: options.cookieOptions,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      // Older @supabase/ssr releases (the peer range starts at 0.5) don't pass `headers`.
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
  await supabase.auth.getUser();

  return response;
}
