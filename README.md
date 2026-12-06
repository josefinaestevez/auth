# @josefinaestevez/auth

Shared Supabase authentication package used by [Veyra](https://github.com/josefinaestevez/veyra) and [Phase](https://github.com/josefinaestevez/phase).

Extracted from Veyra so both apps share one auth implementation instead of duplicating Supabase client factories, the auth context, and the auth callback logic.

## What it contains

| Entry point                               | Exports                                                                                              | Where to use it                                   |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `@josefinaestevez/auth`                   | `getSupabaseConfig()`, `requireSupabaseConfig()`, `safeRedirectPath(next)`, `authCookieOptions(url)` | Anywhere (no server- or browser-only code)        |
| `@josefinaestevez/auth/supabase/client`   | `createBrowserClient(config?, options?)`                                                             | Client Components                                 |
| `@josefinaestevez/auth/supabase/server`   | `createServerClient(config?, options?)` (reads cookies with `next/headers`)                          | Server Components, Server Actions, Route Handlers |
| `@josefinaestevez/auth/supabase/proxy`    | `updateSession(request, options?)`                                                                   | `proxy.ts` (`middleware.ts` before Next.js 16)    |
| `@josefinaestevez/auth/supabase/callback` | `createAuthCallbackHandler(options?)`                                                                | `app/auth/callback/route.ts`                      |
| `@josefinaestevez/auth/react`             | `AuthProvider`, `useAuth()` (built with `"use client"`)                                              | Client Components                                 |

Server-only code and client components live in separate entry points so neither ends up in the wrong bundle.

- **Settings:** `getSupabaseConfig()` returns `{ url, key }` from the environment, or `null` when they're missing (useful when accounts are optional). `requireSupabaseConfig()` throws a clear error instead. Both client factories use the environment unless they're given a config.
- **Auth context:** `AuthProvider` / `useAuth()` track the signed-in user, expose `signOut()`, and open or close an auth modal with an optional callback that runs once after sign-in. If the user can't be loaded (offline, expired session) the reader is treated as signed out. Without Supabase settings, the provider reports a signed-out user instead of throwing.
- **Client options:** both factories take an optional `options` argument, typed from `@supabase/ssr` and passed through as is (the server client keeps managing `cookies` itself). Pass `undefined` as `config` to keep using the environment.
- **Cookie options:** `authCookieOptions({ protocol, hostname })` returns `{ secure: false }` for `http://localhost`, `127.0.0.1` and `[::1]` (browsers drop `Secure` cookies there) and `{ secure: true }` everywhere else.
- **Session refresh:** `updateSession(request, { config?, cookieOptions? })` creates a server client on the request and response cookies, calls `getUser()` and returns the response with the refreshed cookies and cache headers. Which routes run it is the app's `matcher`.
- **Auth callback:** `createAuthCallbackHandler({ fallbackPath?, errorPath?, cookieOptions?, config? })` returns a `GET` handler that exchanges `?code=` for a session and redirects (303, relative `Location`, so the browser stays on the origin that holds the PKCE cookie) to the same-origin `?next=` path, or to `fallbackPath` (default `/`) when `next` is missing or unsafe. A missing code, missing settings or failed exchange goes to `errorPath` (default `/?auth_error=1`) without saying why. Responses are `private, no-store` with `Referrer-Policy: no-referrer`. `cookieOptions` defaults to `authCookieOptions(request.nextUrl)`.
- **Safe redirect:** `safeRedirectPath(next)` keeps only same-origin relative paths for auth callback `next=` params, and falls back to `/`.

## Install

```bash
npm i @josefinaestevez/auth
# peer dependencies (next is needed only for ./supabase/server, ./supabase/proxy and ./supabase/callback)
npm i @supabase/ssr @supabase/supabase-js react next
```

## Usage

```ts
import { createServerClient } from "@josefinaestevez/auth/supabase/server";

const supabase = await createServerClient();
const {
  data: { user },
} = await supabase.auth.getUser();
```

```ts
// proxy.ts: renews an expired session, since Server Components can't set cookies
import type { NextRequest } from "next/server";
import { updateSession } from "@josefinaestevez/auth/supabase/proxy";

export function proxy(request: NextRequest) {
  return updateSession(request);
}

// Every route that reads the session on the server needs the refresh. This skips static files; narrow it
// to your session-reading routes to save the Supabase round trip on public pages.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
```

```ts
// app/auth/callback/route.ts
import { createAuthCallbackHandler } from "@josefinaestevez/auth/supabase/callback";

export const GET = createAuthCallbackHandler({ errorPath: "/?auth_error=1" });
```

```ts
import { authCookieOptions } from "@josefinaestevez/auth";
import { createBrowserClient } from "@josefinaestevez/auth/supabase/client";

// Plain-http localhost gets non-Secure cookies; the session is read from the server callback, not the URL.
const supabase = createBrowserClient(undefined, {
  cookieOptions: authCookieOptions(window.location),
  auth: { detectSessionInUrl: false },
});
```

```tsx
"use client";
import { AuthProvider, useAuth } from "@josefinaestevez/auth/react";
```

## Environment variables

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`, used when the publishable key isn't set)

## Scripts

```bash
npm run build          # tsup: ESM + type declarations in dist/
npm run check:package  # pack, publint, attw, bundle boundaries, Next.js fixture build
npm test               # vitest
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
```

CI (`.github/workflows/ci.yml`) runs lint, type check, tests, build and `check:package` on every PR and push to `main`.

## Releasing

Same flow as `@josefinaestevez/ui`: add a changeset to each PR that changes the package (`npm run changeset`). On `main`, the Release workflow opens a "Version Packages" PR; merging it publishes to npm with trusted publishing and creates the GitHub release.
