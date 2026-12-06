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
 * It calls `getUser()`, which also verifies the session with Supabase. The app decides which routes
 * run it through its `matcher`.
 */
export async function updateSession(request: NextRequest, options: UpdateSessionOptions = {}): Promise<NextResponse> {
  const { url, key } = requireSupabaseConfig(options.config);
  let response = NextResponse.next({ request });

  const supabase = createSupabaseServerClient(url, key, {
    cookieOptions: options.cookieOptions,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        // Later server code in this request sees the refreshed cookies; the browser gets them on the response.
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        // Cache headers keep a CDN from storing a response that carries session cookies.
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  // Nothing may run between creating the client and getUser(): the refresh depends on it.
  await supabase.auth.getUser();

  return response;
}
