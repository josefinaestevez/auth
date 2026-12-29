---
"@josefinaestevez/auth": patch
---

Fix how `AuthProvider` and `updateSession` behave with the real Supabase client:

- `AuthProvider` shows the user Supabase confirms. On a page load the client announces the stored session as a sign-in, which used to win over `getUser()`: a revoked session looked signed in, and profile changes from another device didn't show. When Supabase can't answer (offline, an outage, a rate limit), the stored or initial user stays.
- The auth modal closes after every sign-in, also when it was opened without a callback. The callback runs only after a real sign-in or once Supabase confirms the stored session, no longer on events such as a token refresh.
- `updateSession` waits at most 2.5 seconds for Supabase, then lets the request through without the refresh. An outage used to hold requests with an expired session for about 25 seconds. It also passes the request through, and logs, if the refresh throws.
