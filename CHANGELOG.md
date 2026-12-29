# @josefinaestevez/auth

## 0.3.0

### Minor Changes

- 871395a: Helpers for apps that protect pages or build their own proxy response:

  - `sessionState({ user, error })`, `confirmedUser(user)` and `isConfirmed(user)` on the root entry. `sessionState` tells "signed out" from "Supabase couldn't answer", so an outage doesn't send signed-in readers to sign in. An account whose email isn't confirmed counts as signed out.
  - `refreshSession(request, options?)` and `applySession(response, session)` on `./supabase/proxy`. `refreshSession` returns `{ state, user, cookies, headers }` and leaves the response to the app; `updateSession` is now a wrapper around the two.
  - The auth callback's `errorPath` can be a function of the checked `next` path.
  - `config: null` in the callback and proxy helpers means "not configured", for apps that check their settings themselves.
  - `signOut({ scope })` in `useAuth()`: `"local"` signs out of this device only. Without it, every device, as before.

### Patch Changes

- 90261f2: Use one `Secure` cookie rule and a peer range that installs:

  - `authCookieOptions` follows the same rule as the package's own helpers: `Secure` always in production, and outside it on every protocol but plain http. It used to mark cookies `Secure` on plain http for any host except loopback, so browsers dropped them on a LAN IP or a `.test` domain. `hostname` is still accepted and is now optional. A deployed server where `NODE_ENV` isn't `production`, behind a TLS proxy that forwards plain http, must now set `secure: true` itself.
  - The peer range for `@supabase/supabase-js` starts at 2.108.0, the lowest version `@supabase/ssr` 0.12 installs with.

- 35f7a10: Fix how `AuthProvider` and `updateSession` behave with the real Supabase client:

  - `AuthProvider` shows the user Supabase confirms. On a page load the client announces the stored session as a sign-in, which used to win over `getUser()`: a revoked session looked signed in, and profile changes from another device didn't show. When Supabase can't answer (offline, an outage, a rate limit), the stored or initial user stays.
  - The auth modal closes after every sign-in, also when it was opened without a callback. The callback runs only after a real sign-in or once Supabase confirms the stored session, no longer on events such as a token refresh.
  - `updateSession` waits at most 2.5 seconds for Supabase, then lets the request through without the refresh. An outage used to hold requests with an expired session for about 25 seconds. It also passes the request through, and logs, if the refresh throws.

## 0.2.1

### Patch Changes

- 536fddd: The npm description says what the package does today, and the package has keywords. No code changes.

## 0.2.0

### Minor Changes

- d68ae2f: New entry `@josefinaestevez/auth/supabase/callback` with `createAuthCallbackHandler({ fallbackPath?, errorPath?, cookieOptions?, config? })`, a `GET` route handler for `app/auth/callback/route.ts`. It exchanges the `code` for a session and redirects with a 303 to the same-origin path in `next` (checked with `safeRedirectPath`), or to `errorPath` when the code is missing or the exchange fails. Responses are `Cache-Control: private, no-store` and `Referrer-Policy: no-referrer`.
- 8282c20: `createBrowserClient(config?, options?)` and `createServerClient(config?, options?)` accept the `@supabase/ssr` client options (`cookieOptions`, `auth` and so on) and pass them through; the server client keeps managing `cookies` itself. New `authCookieOptions({ protocol, hostname })` on the root entry returns non-`Secure` cookie options for `http://localhost`, `127.0.0.1` and `[::1]`, and `Secure` everywhere else.
- 20ed1cd: First published release. The package now builds and works in Next.js apps:

  - Entry points: `.` (`getSupabaseConfig`, `requireSupabaseConfig`, `safeRedirectPath`), `./supabase/client` (`createBrowserClient`), `./supabase/server` (`createServerClient`) and `./react` (`AuthProvider`, `useAuth`, marked `"use client"`). `AuthProvider` moved from the root entry to `./react`, so server code can't reach client bundles.
  - `createBrowserClient` and `createServerClient` no longer call themselves; they read `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, falling back to `NEXT_PUBLIC_SUPABASE_ANON_KEY`, accept an explicit config, and throw a clear error when Supabase isn't configured.
  - `AuthProvider` no longer stays loading when the user can't be fetched, reports signed out when Supabase isn't configured, and cancels a pending after-sign-in callback on unmount.

- 75d97b2: Supported versions are now the ones the package is tested on: Node 26 or newer (`engines`), `next` `>=16.0.0 <17` and `@supabase/ssr` `>=0.12.0 <0.13`. Each range widens once the test app builds against the new version.
- 334ef6c: `AuthProvider` takes `initialUser` (the user the server already knows, `null` for signed out), so pages render it without a loading state; the browser still verifies it with `getUser()`, and keeps it if Supabase can't be reached. It also takes `clientOptions`, passed to the browser client it creates (an object, or a function for values that need `window`, such as `() => ({ cookieOptions: authCookieOptions(window.location) })`). `AuthProviderProps` is exported from `./react`.

  `react.js` no longer bundles its own copy of the config and client helpers: all entries now build together and share chunks, so apps get one copy of them.

- be2054b: New entry `@josefinaestevez/auth/supabase/proxy` with `updateSession(request, options?)`: refreshes the Supabase session in the app's `proxy.ts` and returns the response with the refreshed cookies and cache headers. `options` takes `config` and `cookieOptions`.
- 185225d: Session cookies are `Secure` by default in every helper, not only in the auth callback. `updateSession`, `createBrowserClient` (in the browser), `createServerClient` and `createAuthCallbackHandler` set `secure: true` in production, whatever the URL (a TLS proxy may forward to `http://localhost`), and outside production follow the URL's protocol, so plain-http development works on localhost, a LAN IP or a `.test` domain. The `cookieOptions` you pass are kept, and only an explicit `secure: false` turns `Secure` off (`undefined` counts as not set); before, the callback's `cookieOptions` replaced its default, so `{ domain }` dropped `Secure`. **Breaking for plain-http production:** any production build served over plain http (an internal host or LAN server without TLS, or a local `next start` in Safari) now needs `cookieOptions: { secure: false }` in every helper, or browsers drop the session cookies. `authCookieOptions` follows the same rule: always `Secure` in production. `updateSession` now passes the request through, logging once (an error in production), instead of throwing when Supabase isn't configured. `authCookieOptions` ignores case.

### Patch Changes

- 4d47b7a: Fix `AuthProvider` races and sign-out errors, and export the context type:

  - A late `getUser()` result no longer overwrites a newer auth event (`SIGNED_IN`, or `SIGNED_OUT` from another tab) that arrived first.
  - `signOut()` rejects with the error Supabase returns, so a failed sign-out no longer looks successful.
  - `AuthContextValue` is exported from `./react`, so apps can type mocks and wrappers.

- 53d4d12: `package.json` declares its `repository`, and releases are published with an npm provenance attestation.
- 672b346: `safeRedirectPath` (and so the auth callback's `next`) no longer lets a path such as `/.//evil.com` through: it normalised to `//evil.com`, which browsers follow to another site. Paths that don't parse, such as `//`, return `/` instead of throwing.
