---
"@josefinaestevez/auth": patch
---

Use one `Secure` cookie rule and a peer range that installs:

- `authCookieOptions` follows the same rule as the package's own helpers: `Secure` always in production, and outside it on every protocol but plain http. It used to mark cookies `Secure` on plain http for any host except loopback, so browsers dropped them on a LAN IP or a `.test` domain. `hostname` is still accepted and is now optional. A deployed server where `NODE_ENV` isn't `production`, behind a TLS proxy that forwards plain http, must now set `secure: true` itself.
- The peer range for `@supabase/supabase-js` starts at 2.108.0, the lowest version `@supabase/ssr` 0.12 installs with.
