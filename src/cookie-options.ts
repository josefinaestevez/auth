/**
 * Cookie options for Supabase auth cookies. They are `Secure` everywhere except plain `http://` on a
 * loopback host, because browsers drop `Secure` cookies on `http://localhost`, which would break sign-in
 * in local development. Anything else (a real host over `http://`, or `https://` anywhere) stays `Secure`.
 *
 * Pass it as `cookieOptions` to the client factories, with `window.location` in the browser or the
 * request URL on the server.
 */
export function authCookieOptions({ protocol, hostname }: Pick<URL, "protocol" | "hostname">) {
  const loopback = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  return { secure: protocol !== "http:" || !loopback };
}
