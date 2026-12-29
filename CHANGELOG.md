# @josefinaestevez/auth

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
