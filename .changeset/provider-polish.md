---
"@josefinaestevez/auth": minor
---

`AuthProvider` takes `initialUser` (the user the server already knows, `null` for signed out), so pages render it without a loading state; the browser still verifies it with `getUser()`, and keeps it if Supabase can't be reached. It also takes `clientOptions`, passed to the browser client it creates (an object, or a function for values that need `window`, such as `() => ({ cookieOptions: authCookieOptions(window.location) })`). `AuthProviderProps` is exported from `./react`.

`react.js` no longer bundles its own copy of the config and client helpers: all entries now build together and share chunks, so apps get one copy of them.
