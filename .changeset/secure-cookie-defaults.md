---
"@josefinaestevez/auth": minor
---

Session cookies are `Secure` by default everywhere, not only in the auth callback. `updateSession`, `createBrowserClient` (in the browser), `createServerClient` and `createAuthCallbackHandler` use `authCookieOptions` for the current URL as the default and merge the `cookieOptions` you pass over it, so passing `{ domain }` or `{ sameSite }` no longer drops `Secure`; set `secure: false` to turn it off. `createServerClient` reads the protocol and host from the request headers for this. `updateSession` now passes the request through instead of throwing when Supabase isn't configured.
