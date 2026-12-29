---
"@josefinaestevez/auth": patch
---

`safeRedirectPath` (and so the auth callback's `next`) no longer lets a path such as `/.//evil.com` through: it normalised to `//evil.com`, which browsers follow to another site. Paths that don't parse, such as `//`, return `/` instead of throwing.
