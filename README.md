# @josefinaestevez/auth

Supabase authentication for Next.js: browser and server clients, session refresh, the auth callback route, and a React AuthProvider.

It was extracted from [Veyra](https://github.com/josefinaestevez/veyra) so that Veyra and [Marea](https://github.com/josefinaestevez/marea) can share one implementation. It is [on npm](https://www.npmjs.com/package/@josefinaestevez/auth), but **neither app uses it yet**: each still has its own copy, and adopting the package is the next step ([#47](https://github.com/josefinaestevez/auth/issues/47)).

## Stack

- TypeScript (strict), published as ESM with type declarations, built with tsup.
- React 19 and Next.js 16 (Next.js is an optional peer).
- Supabase through `@supabase/ssr` 0.12 and `@supabase/supabase-js` 2.
- Tests with Vitest; releases with Changesets.

## What it contains

| Entry point                               | Exports                                                                                                                                                                  | Where to use it                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `@josefinaestevez/auth`                   | `getSupabaseConfig()`, `requireSupabaseConfig()`, `safeRedirectPath(next)`, `authCookieOptions(url)`, `sessionState(answer)`, `confirmedUser(user)`, `isConfirmed(user)` | Anywhere (no server- or browser-only code)        |
| `@josefinaestevez/auth/supabase/client`   | `createBrowserClient(config?, options?)`                                                                                                                                 | Client Components                                 |
| `@josefinaestevez/auth/supabase/server`   | `createServerClient(config?, options?)` (reads cookies with `next/headers`)                                                                                              | Server Components, Server Actions, Route Handlers |
| `@josefinaestevez/auth/supabase/proxy`    | `updateSession(request, options?)`, `refreshSession(request, options?)`, `applySession(response, session)`                                                               | `proxy.ts`                                        |
| `@josefinaestevez/auth/supabase/callback` | `createAuthCallbackHandler(options?)`                                                                                                                                    | `app/auth/callback/route.ts`                      |
| `@josefinaestevez/auth/react`             | `AuthProvider`, `useAuth()` (built with `"use client"`)                                                                                                                  | Client Components                                 |

Server-only code and client components live in separate entry points so neither ends up in the wrong bundle.

- **Settings:** `getSupabaseConfig()` returns `{ url, key }` from the environment, or `null` when they're missing (useful when accounts are optional). `requireSupabaseConfig()` throws a clear error instead. Both client factories use the environment unless they're given a config.
- **Auth context:** `AuthProvider` / `useAuth()` track the signed-in user, expose `signOut()` (every device, Supabase's default; `signOut({ scope: "local" })` for this one), and hold the open state of an auth modal. The modal closes after sign-in, and a callback given to `openAuthModal(callback)` then runs once. A revoked or expired session means signed out; if Supabase can't answer (offline, an outage), the user from `initialUser` or the stored session stays. Without Supabase settings, the provider reports a signed-out user instead of throwing.
- **Client options:** both factories take an optional `options` argument, typed from `@supabase/ssr` and passed through as is (the server client keeps managing `cookies` itself). Pass `undefined` as `config` to keep using the environment.
- **Cookie options:** session cookies are `Secure` by default in every helper. In production always (a TLS proxy may forward to `http://localhost`); outside production they follow the URL's protocol (`updateSession` and the callback use the request URL, the browser client `window.location`, the server client `X-Forwarded-Proto`), so local development over plain http works on localhost, a LAN IP or a `.test` domain. The `cookieOptions` you pass are kept; only an explicit `secure: false` turns `Secure` off. `authCookieOptions({ protocol, hostname })` gives the same default to Supabase clients you create yourself (`hostname` is optional and doesn't change the result). "Production" means `NODE_ENV` is `production`: a deployed server that runs without it, behind a TLS proxy that forwards plain http, has to pass `cookieOptions: { secure: true }`. A production build served over plain http (no TLS) needs `cookieOptions: { secure: false }`.
- **Session refresh:** two helpers for `proxy.ts`. Which routes run them is the app's `matcher`; keep it narrow, because each request waits for Supabase, for at most 2.5 seconds. In an outage the request goes on without the refresh, and a later one tries again. Without Supabase settings they do nothing and log once (an error in production, a warning elsewhere).
  - `updateSession(request, { config?, cookieOptions? })` returns the response to send on, with the refreshed cookies and cache headers.
  - `refreshSession(request, options?)` returns `{ state, user, cookies, headers }`, for a proxy that redirects signed-out visitors or builds its own response. `applySession(response, session)` puts the cookies and headers on that response.
- **Session state:** `sessionState({ user, error })` reads a `getUser()` answer as `"signedIn"`, `"signedOut"` or `"unknown"` (Supabase couldn't answer), so an outage doesn't send signed-in readers to sign in. An account whose email isn't confirmed counts as signed out; `confirmedUser(user)` applies the same rule to a user. Both need an email, so they don't suit phone or anonymous sign-in.
- **Auth callback:** `createAuthCallbackHandler({ fallbackPath?, errorPath?, cookieOptions?, config? })` returns a `GET` handler that exchanges `?code=` for a session and redirects (303, relative `Location`, so the browser stays on the origin that holds the PKCE cookie) to the same-origin `?next=` path, or to `fallbackPath` (default `/`) when `next` is missing or unsafe. A missing code, missing settings or failed exchange goes to `errorPath` (default `/?auth_error=1`, or a function of the checked `next` path) without saying why. `config: null` means the app found its settings missing or invalid. Responses are `private, no-store` with `Referrer-Policy: no-referrer`. See Cookie options above for `cookieOptions`.
- **Safe redirect:** `safeRedirectPath(next)` keeps only same-origin relative paths for auth callback `next=` params, and falls back to `/`.

## Getting started

You need Node 26 or newer (`.nvmrc`).

```bash
npm install
npm run build
```

There is no app to run; `npm run dev` rebuilds on change.

To use it in an app, install it with its peer dependencies (`next` is needed only for `./supabase/server`, `./supabase/proxy` and `./supabase/callback`):

```bash
npm i @josefinaestevez/auth @supabase/ssr@0.12 @supabase/supabase-js react next
```

`@supabase/ssr` sets the lowest `@supabase/supabase-js` that installs: 2.114 for its current 0.12 release.

To try unreleased changes, run `npm pack` here and install the tarball in the app instead.

The app sets these environment variables (the package has no `.env` file of its own):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`, used when the publishable key isn't set)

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
// proxy.ts, when it also protects pages or builds the response itself
import { NextResponse, type NextRequest } from "next/server";
import { applySession, refreshSession } from "@josefinaestevez/auth/supabase/proxy";

export async function proxy(request: NextRequest) {
  const session = await refreshSession(request);
  // Only "signedOut" redirects: on "unknown" Supabase couldn't answer, and the page decides.
  if (session.state === "signedOut" && request.nextUrl.pathname.startsWith("/journal")) {
    return applySession(NextResponse.redirect(new URL("/sign-in", request.url)), session);
  }
  // After refreshSession, so the page renders with the refreshed cookies.
  const headers = new Headers(request.headers);
  headers.set("x-example", "1");
  return applySession(NextResponse.next({ request: { headers } }), session);
}
```

```ts
// app/auth/callback/route.ts
import { createAuthCallbackHandler } from "@josefinaestevez/auth/supabase/callback";

export const GET = createAuthCallbackHandler({ errorPath: "/?auth_error=1" });
```

```ts
import { createBrowserClient } from "@josefinaestevez/auth/supabase/client";

// The session is read from the server callback, not the URL.
const supabase = createBrowserClient(undefined, { auth: { detectSessionInUrl: false } });
```

```tsx
// app/providers.tsx
"use client";
import { AuthProvider, useAuth } from "@josefinaestevez/auth/react";
import type { User } from "@supabase/supabase-js";
import type { ReactNode } from "react";

// `initialUser` is the user the server already read (null for signed out), so the first render has no
// loading flash. The browser still verifies it. `clientOptions` (optional) reach every browser client the
// provider makes; the function form runs in the browser, where `window` exists.
export function Providers({ children, user }: { children: ReactNode; user: User | null }) {
  return (
    <AuthProvider initialUser={user} clientOptions={() => ({ auth: { detectSessionInUrl: false } })}>
      {children}
      <AuthModal />
    </AuthProvider>
  );
}

// The provider tracks the modal's state; the modal itself is yours.
function AuthModal() {
  const { isAuthModalOpen, closeAuthModal } = useAuth();
  if (!isAuthModalOpen) return null;
  return <dialog open>{/* sign-in form; call closeAuthModal() to dismiss */}</dialog>;
}

// Anywhere below it. The callback runs once, after the user signs in.
function SaveButton({ save }: { save: () => void }) {
  const { user, openAuthModal } = useAuth();
  return <button onClick={() => (user ? save() : openAuthModal(save))}>Save</button>;
}
```

## Adopting it in Marea and Veyra

Not done yet. These are the package's counterparts in each app:

| Package                             | Marea                            | Veyra                                |
| ----------------------------------- | -------------------------------- | ------------------------------------ |
| `safeRedirectPath`                  | `lib/safe-redirect.ts`           | `src/lib/safe-redirect.ts`           |
| `getSupabaseConfig`                 | `lib/supabase/config.ts`         | `src/lib/supabase/config.ts`         |
| `authCookieOptions`                 | `lib/supabase/cookie-options.ts` | `src/lib/supabase/cookie-options.ts` |
| `createAuthCallbackHandler`         | `app/auth/callback/route.ts`     | `src/app/auth/callback/route.ts`     |
| `refreshSession` (`supabase/proxy`) | `proxy.ts`                       | `src/proxy.ts`                       |
| `AuthProvider` / `useAuth`          | `components/useAuthUser.ts`      | `src/contexts/AuthContext.tsx`       |
| `sessionState` / `confirmedUser`    | `lib/supabase/session-state.ts`  | `src/lib/supabase/session-state.ts`  |

Everything but the provider is ready to swap. In `proxy.ts` both apps need `refreshSession`, and in the callback an `errorPath` function. Marea also passes its own `config`, since it checks the key's format (`lib/supabase/key.ts`). The provider comes last: Marea loads the Supabase client only for visitors with a session, and Veyra's modal can keep an action across an OAuth redirect.

Tests that import the package need it inlined in Vitest, because Node can't resolve `next/server` from an installed ESM package: `test: { server: { deps: { inline: ["@josefinaestevez/auth"] } } }`. That also lets `vi.mock("@supabase/ssr")` reach it.

Keep in the app what is specific to it: which routes the proxy matches, the pages it protects, and the modal UI.

## Scripts and checks

```bash
npm run lint           # eslint
npm run format:check   # prettier --check
npm run typecheck      # tsc --noEmit
npm run build          # tsup: ESM + type declarations in dist/
npm test               # vitest
npm run test:coverage  # vitest with coverage; fails below the thresholds
npm run check:package  # pack, publint, attw, bundle boundaries, Next.js fixture build (needs network)
```

CI (`.github/workflows/ci.yml`) runs lint, format check, type check, tests with coverage, build and `check:package` on every PR and push to `main`.

## Project structure

```
src/        entry points and helpers (supabase/ clients, contexts/ AuthProvider)
tests/      Vitest tests
fixtures/   Next.js app built against the packed package
scripts/    check-package.sh
docs/       codebase audit
.changeset/ changes waiting for the next release
```

## Technical decisions

- **One entry point per runtime.** Server-only code (`next/headers`) and client components can't reach the wrong bundle. The cost is longer import paths; `check:package` fails if a browser entry reaches `next/headers`.
- **`Secure` cookies by default.** `@supabase/ssr` doesn't set `secure`, and a TLS proxy can make a production request look like plain http, so production ignores the protocol. The cost: a production build served without TLS has to pass `secure: false`.
- **The callback redirects with a relative `Location`.** The browser stays on the origin that holds the PKCE cookie, whatever host the server thinks it has. Failures don't say why, which keeps details out of the URL and gives the user a less specific message.
- **The provider asks Supabase who is signed in, instead of trusting local storage.** That costs a request on mount; with `initialUser` from the server the first render doesn't wait for it, and an unreachable Supabase doesn't sign the reader out. The client also announces the stored session as a sign-in on every page load, so the provider tells that apart from a real one. Use the browser's user for display and authorize on the server.
- **Tested as an app installs it.** CI packs the tarball and builds a Next.js fixture against it, which catches broken exports and types that unit tests miss. It is slower and needs the network, and peer ranges are only widened once the fixture passes.

## Releasing

Same flow as `@josefinaestevez/ui`: add a changeset to each PR that changes the package (`npm run changeset`). On `main`, the Release workflow first runs lint, type check, tests with coverage and `check:package` in a read-only job; only if they pass does the release job open a "Version Packages" PR; merging it publishes to npm with trusted publishing (no npm token in the repo) and a provenance attestation, which npm checks against `repository` in `package.json`, and creates the GitHub release.

Released versions are in `CHANGELOG.md`; pending changes are in `.changeset/`.

## Licence

[MIT](LICENSE)
