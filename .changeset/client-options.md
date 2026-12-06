---
"@josefinaestevez/auth": minor
---

`createBrowserClient(config?, options?)` and `createServerClient(config?, options?)` accept the `@supabase/ssr` client options (`cookieOptions`, `auth` and so on) and pass them through; the server client keeps managing `cookies` itself. New `authCookieOptions({ protocol, hostname })` on the root entry returns non-`Secure` cookie options for `http://localhost`, `127.0.0.1` and `[::1]`, and `Secure` everywhere else.
