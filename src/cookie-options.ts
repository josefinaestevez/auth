/** Whether this is a production build. Guarded: a bundle without Next.js may not define `process`. */
function isProduction(): boolean {
  return typeof process !== "undefined" && process.env.NODE_ENV === "production";
}

/**
 * Cookie options for Supabase auth cookies, for a Supabase client you create yourself (the package's
 * clients, `updateSession` and the auth callback already apply `resolveCookieOptions`). `Secure` always in
 * production, whatever the URL (a TLS proxy may forward to `http://localhost`); outside production `Secure`
 * except plain `http://` on a loopback host, where browsers drop `Secure` cookies.
 */
export function authCookieOptions({ protocol, hostname }: Pick<URL, "protocol" | "hostname">) {
  const host = hostname.toLowerCase();
  const loopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  return { secure: isProduction() || protocol.toLowerCase() !== "http:" || !loopback };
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
