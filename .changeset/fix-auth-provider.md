---
"@josefinaestevez/auth": patch
---

Fix `AuthProvider` races and sign-out errors, and export the context type:

- A late `getUser()` result no longer overwrites a newer auth event (`SIGNED_IN`, or `SIGNED_OUT` from another tab) that arrived first.
- `signOut()` rejects with the error Supabase returns, so a failed sign-out no longer looks successful.
- `AuthContextValue` is exported from `./react`, so apps can type mocks and wrappers.
