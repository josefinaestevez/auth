---
"@josefinaestevez/auth": minor
---

New entry `@josefinaestevez/auth/supabase/callback` with `createAuthCallbackHandler({ fallbackPath?, errorPath?, cookieOptions?, config? })`, a `GET` route handler for `app/auth/callback/route.ts`. It exchanges the `code` for a session and redirects with a 303 to the same-origin path in `next` (checked with `safeRedirectPath`), or to `errorPath` when the code is missing or the exchange fails. Responses are `Cache-Control: private, no-store` and `Referrer-Policy: no-referrer`.
