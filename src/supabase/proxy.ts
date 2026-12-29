import { createServerClient as createSupabaseServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig, type SupabaseConfig } from "../config";
import { resolveCookieOptions } from "../cookie-options";
import { confirmedUser, sessionState, type SessionState } from "../session-state";
import type { ServerClientOptions } from "./server";

/**
 * How long a request waits for Supabase. Without a limit, supabase-js retries a failing refresh for up to
 * 30 seconds, so an outage at Supabase would stall every page the proxy matches.
 */
const SESSION_DEADLINE_MS = 2500;

export interface UpdateSessionOptions {
  /** Supabase settings; defaults to the environment's. Pass null when the app finds them missing or invalid. */
  config?: SupabaseConfig | null;
  /**
   * Passed to `@supabase/ssr`. Cookies are `Secure` unless you set `secure: false` (outside production, also
   * on plain http; see `resolveCookieOptions`).
   */
  cookieOptions?: ServerClientOptions["cookieOptions"];
}

export interface RefreshedSession {
  /** "unknown" when Supabase couldn't answer in time or isn't configured: let the page decide. */
  state: SessionState;
  /** The verified user, or null unless `state` is "signedIn". */
  user: User | null;
  /** Cookies the refresh set or cleared. `applySession` puts them on a response. */
  cookies: { name: string; value: string; options: Parameters<NextResponse["cookies"]["set"]>[2] }[];
  /** Headers that keep a CDN from storing a response that carries session cookies. */
  headers: Record<string, string>;
}

/**
 * Refreshes the Supabase session for a request and says who is signed in, for a `proxy.ts` that builds its own
 * response (a redirect to sign in, a rewrite, a Content-Security-Policy). If the proxy needs none of that, use
 * `updateSession`.
 *
 * The refreshed cookies are already set on `request`, so build the response after this call, with the request's
 * headers as they are then (`new Headers(request.headers)`). Then pass every response, redirects included, to
 * `applySession`: a refresh token works once, so losing the new cookies can sign the reader out.
 *
 * It waits at most 2.5 seconds for Supabase. After that `state` is "unknown" and the cookies stay as they were,
 * so a later request can try again.
 */
export async function refreshSession(
  request: NextRequest,
  options: UpdateSessionOptions = {}
): Promise<RefreshedSession> {
  const session: RefreshedSession = { state: "unknown", user: null, cookies: [], headers: {} };
  const config = options.config === undefined ? getSupabaseConfig() : options.config;
  if (!config) {
    warnUnconfigured();
    return session;
  }

  // A refresh that ends after the deadline must not change a request that has already gone on.
  let expired = false;
  const supabase = createSupabaseServerClient(config.url, config.key, {
    cookieOptions: resolveCookieOptions(request.nextUrl, options.cookieOptions),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      // Can run more than once per request (a refresh, then chunk cleanup), so it adds to what is there.
      setAll(cookiesToSet, headers) {
        if (expired) return;
        cookiesToSet.forEach(({ name, value, options: cookieOptions }) => {
          request.cookies.set(name, value);
          session.cookies.push({ name, value, options: cookieOptions });
        });
        Object.assign(session.headers, headers);
      },
    },
  });

  // Nothing may run between creating the client and getUser(): the refresh depends on it.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, SESSION_DEADLINE_MS, null);
  });
  try {
    const answer = await Promise.race([supabase.auth.getUser(), deadline]);
    if (answer) {
      session.state = sessionState({ user: answer.data.user, error: answer.error });
      session.user = confirmedUser(answer.data.user);
    }
  } catch (error) {
    // Supabase returns the failures it expects; anything thrown must not take the page down with it.
    console.error("[@josefinaestevez/auth] The session could not be refreshed.", error);
  } finally {
    expired = true;
    clearTimeout(timer);
  }
  return session;
}

/** Sets the refreshed cookies and their cache headers on `response`, and returns it. See `refreshSession`. */
export function applySession<T extends NextResponse>(
  response: T,
  { cookies, headers }: Pick<RefreshedSession, "cookies" | "headers">
): T {
  cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
  Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
  return response;
}

/**
 * Refreshes the Supabase session for a request and returns the response to send on, with the refreshed cookies
 * set. Call it from the app's `proxy.ts` and return the result. To redirect signed-out visitors or build the
 * response yourself, use `refreshSession`.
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
  const session = await refreshSession(request, options);
  return applySession(NextResponse.next({ request }), session);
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
