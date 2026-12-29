/** Whether this is a production build. Guarded: a bundle without Next.js may not define `process`. */
function isProduction(): boolean {
  return typeof process !== "undefined" && process.env.NODE_ENV === "production";
}

/**
 * The cookie options every helper passes to `@supabase/ssr`: the caller's, with `secure` defaulted.
 * In production `secure` is always on, whatever the URL says (a TLS proxy may forward to
 * `http://localhost`). Outside production it follows the protocol, so local development over plain
 * http works on any host (localhost, a LAN IP, a `.test` domain). Only an explicit `secure: false` from
 * the caller turns it off; an `undefined` value counts as not set.
 */
export function resolveCookieOptions<T extends { secure?: boolean }>(
  origin: Pick<URL, "protocol">,
  custom?: T
): T & { secure: boolean } {
  const secure = custom?.secure ?? (isProduction() || origin.protocol.toLowerCase() !== "http:");
  return { ...(custom as T), secure };
}

/**
 * Cookie options for Supabase auth cookies, for a Supabase client you create yourself. The same rule as the
 * package's own clients, `updateSession` and the auth callback (`resolveCookieOptions`), so an app can mix
 * them: `Secure` always in production, and outside it on every protocol but plain `http:`. `hostname` is
 * accepted, so a whole `URL` or `window.location` still fits, but it doesn't change the result.
 *
 * Production means `NODE_ENV` is `production`. A deployed server without it (or a runtime with no `process`)
 * that sees plain http behind a TLS proxy must set `secure: true` itself.
 */
export function authCookieOptions({ protocol }: Pick<URL, "protocol"> & Partial<Pick<URL, "hostname">>): {
  secure: boolean;
} {
  return resolveCookieOptions({ protocol });
}
