---
"@josefinaestevez/auth": minor
---

Session cookies are `Secure` by default in every helper, not only in the auth callback. `updateSession`, `createBrowserClient` (in the browser), `createServerClient` and `createAuthCallbackHandler` set `secure: true` in production, whatever the URL (a TLS proxy may forward to `http://localhost`), and outside production follow the URL's protocol, so plain-http development works on localhost, a LAN IP or a `.test` domain. The `cookieOptions` you pass are kept, and only an explicit `secure: false` turns `Secure` off (`undefined` counts as not set); before, the callback's `cookieOptions` replaced its default, so `{ domain }` dropped `Secure`. A local `next start` (production mode) over plain http now needs `cookieOptions: { secure: false }` in Safari. `updateSession` now passes the request through, with a one-time warning, instead of throwing when Supabase isn't configured. `authCookieOptions` ignores case.
