/**
 * Cookie options for Supabase auth cookies. They are `Secure` everywhere except plain `http://` on a
 * loopback host, because browsers drop `Secure` cookies on `http://localhost`, which would break sign-in
 * in local development. Anything else (a real host over `http://`, or `https://` anywhere) stays `Secure`.
 *
 * The package's clients, `updateSession` and the auth callback already apply the same rule themselves
 * (see `resolveCookieOptions`); use this for a Supabase client you create yourself.
 */
export function authCookieOptions({ protocol, hostname }: Pick<URL, "protocol" | "hostname">) {
  const host = hostname.toLowerCase();
  const loopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  return { secure: protocol.toLowerCase() !== "http:" || !loopback };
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
  const production = process.env.NODE_ENV === "production";
  const secure = custom?.secure ?? (production || origin.protocol.toLowerCase() !== "http:");
  return { ...(custom as T), secure };
}
