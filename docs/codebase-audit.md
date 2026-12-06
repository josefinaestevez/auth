# Codebase audit: @josefinaestevez/auth

Date: 2026-12-05 · Scope: whole repo at `main` (after #6 and #10) · Reviewer: Claude Code (`/codebase-audit`)

## 1. Snapshot

- **Stack:** TypeScript 6 (strict), React 19, `@supabase/ssr` 0.12, Next.js 16 (optional peer), tsup 9, Vitest 5 + Testing Library, ESLint 10, Changesets. About 230 lines of source and 270 of tests.
- **Overall:** small, focused and now well-tooled. It has four entry points with an enforced server/client boundary, 41 tests, and `check:package` (publint, attw, bundle boundaries, a Next.js fixture build). The code is easy to read. The main gaps are in scope, not quality: the package doesn't yet cover what Phase and Veyra actually configure (cookie options, client options, proxy session refresh, callback route), so neither app can adopt it as-is. `AuthProvider` also has one real race between `getUser()` and auth events.
- **What an interviewer would notice:**
  - 👍 The entry-point split, and the CI check that proves server code can't reach browser bundles.
  - 👍 The redirect sanitizer, with adversarial tests (`//evil.com`, `/\evil.com`, `/\t/evil.com`).
  - 👎 "Shared auth package" but no session-refresh proxy or callback handler, and the server client's comment points to a proxy the package doesn't provide.

## 2. Findings

| ID  | Area           | Finding                                                                           | Location                                                              | Severity | Effort |
| --- | -------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------- | ------ |
| F1  | Correctness    | A late `getUser()` result can overwrite a newer auth event                        | `src/contexts/AuthProvider.tsx:51-75`                                 | High     | S      |
| F2  | Architecture   | Client factories can't take `@supabase/ssr` options, so Phase can't adopt them    | `src/supabase/client.ts:5`, `src/supabase/server.ts:9`                | High     | S      |
| F3  | Architecture   | No proxy session-refresh helper, though `server.ts` relies on one                 | `src/supabase/server.ts:22`                                           | Med      | M      |
| F4  | Architecture   | No auth callback route handler (code exchange plus `next=`)                       | n/a (veyra#7)                                                         | Med      | M      |
| F5  | Error handling | `signOut()` ignores the `{ error }` Supabase returns                              | `src/contexts/AuthProvider.tsx:94-98`                                 | Med      | S      |
| F6  | UX             | No way to pass a server-known user, so every page starts "loading"                | `src/contexts/AuthProvider.tsx:37-39`                                 | Med      | S      |
| F7  | Types          | `AuthContextValue` isn't exported, so apps can't type mocks or wrappers           | `src/contexts/AuthProvider.tsx:20`                                    | Low      | S      |
| F8  | Testing        | The `getUser` failure test passes even without the `catch`                        | `tests/auth-provider.test.tsx` ("ends signed out when getUser fails") | Low      | S      |
| F9  | Build          | `react.js` bundles its own copy of the config and client helpers                  | `tsup.config.ts:10-25`                                                | Low      | S      |
| F10 | Docs           | README has no `AuthProvider` modal example and no adoption guide for the two apps | `README.md`                                                           | Low      | S      |

## 3. Details

### F1: A late `getUser()` result can overwrite a newer auth event (High, S)

**Problem:** the effect starts `getUser()` (a network call) and subscribes to `onAuthStateChange` at the same time. If an event arrives before `getUser()` resolves, for example `SIGNED_OUT` in another tab or `SIGNED_IN` from the modal, the late `.then` calls `setUser(data.user)` with the older value. The UI then shows the wrong user until the next event.

**Why it matters:** the context exists to be the single source of truth, and here the two sources can disagree.

**Fix:** `@supabase/ssr`'s client emits `INITIAL_SESSION` as soon as you subscribe, so use that to end loading. That removes the race and the extra network request. If a server-checked user is wanted, keep `getUser()` but ignore its result once any event has arrived:

```ts
let settled = false;
supabase.auth.getUser()
  .then(({ data }) => { if (active && !settled) setUser(data.user ?? null); })
  ...
onAuthStateChange((_event, session) => {
  settled = true;
  ...
});
```

Add a test where the event fires before `getUser` resolves.

### F2: Client factories don't accept options (High, S)

**Problem:** `createBrowserClient(config?)` and `createServerClient(config?)` take only URL and key. Phase passes `cookieOptions: authCookieOptions(location)` (non-`secure` cookies on `http://localhost`) and `auth: { detectSessionInUrl: false }`. It also checks that the key looks like `sb_publishable_…`.

**Why it matters:** the package can't replace Phase's `lib/supabase/browser.ts`, which is half of its reason to exist.

**Fix:** pass options through, typed from `@supabase/ssr`:

```ts
type BrowserOptions = Parameters<typeof createSupabaseBrowserClient>[2];
export function createBrowserClient(
  config?: SupabaseConfig | null,
  options?: BrowserOptions,
) {
  const { url, key } = requireSupabaseConfig(config ?? undefined);
  return createSupabaseBrowserClient(url, key, options);
}
```

Optionally move Phase's `authCookieOptions` into the package, since it applies to both apps.

### F3: No proxy session-refresh helper (Med, M)

**Problem:** `server.ts:22` says "the proxy refreshes the session instead", but the package doesn't ship one. Veyra has its own `src/proxy.ts` and Phase has none.

**Fix:** add `./supabase/proxy` exporting `updateSession(request)`. It would create a server client on request and response cookies, call `getUser()`, and return the response with the refreshed cookies (Veyra's `src/proxy.ts` body). Add tests with a mocked `NextRequest`, and a `proxy.ts` in the fixture.

### F4: No auth callback route handler (Med, M)

**Problem:** both apps have to write the code exchange themselves. Phase's `app/auth/callback/route.ts` is about 40 lines with careful details: a 303 redirect, the same origin as the PKCE cookie, `no-store`, `no-referrer`. `safeRedirectPath` exists for exactly this handler, but its caller lives outside the package.

**Fix:** add `createAuthCallbackHandler({ fallback?, errorPath?, cookieOptions? })`, which returns a `GET` handler that uses `safeRedirectPath(next)`. Base it on Phase's version and test it like Phase's `route.test.ts`.

### F5: `signOut()` ignores errors (Med, S)

**Problem:** `auth.signOut()` resolves with `{ error }` instead of throwing, so a failed sign-out (offline) looks like a success to the caller.

**Fix:** `const { error } = await …signOut(); if (error) throw error;`, and document that it rejects. Add a test.

### F6: No initial user from the server (Med, S)

**Problem:** the provider always starts with `user: null` and loading. Pages whose server already knows the user flash a loading or signed-out state first.

**Fix:** accept an `initialUser?: User | null` prop. When it's set, start with that user and not loading, and let events take over from there. Server layouts pass `(await supabase.auth.getUser()).data.user`.

### F7: `AuthContextValue` isn't exported (Low, S)

Export it as a type (and rename it to `AuthContextValue` / `AuthState`) from `./react`, so tests in the apps can build a fake context without `as any`.

### F8: The failure test doesn't prove the `catch` (Low, S)

`.finally` ends loading with or without the `catch`, so the test passes either way. The only difference is an unhandled rejection. Assert that none happens, for example by listening to `unhandledrejection`, or use Vitest's `dangerouslyIgnoreUnhandledErrors: false` (the default) and check that the run reports no errors.

### F9: Duplicated helpers in `react.js` (Low, S)

The two tsup configs are built separately, so `getSupabaseConfig` and `createBrowserClient` end up both in a shared chunk and inside `react.js`. It works (the browser client is a singleton in `@supabase/ssr`), but it's duplicated code. To fix it, build all entries in one config and add `"use client"` only to `react.js` (with tsup's `esbuildPlugins` or a small `onSuccess` step), then check the bundles with `check:package`.

### F10: README (Low, S)

Add:

- an `AuthProvider` example with the modal and `openAuthModal(onSuccess)`;
- a short "Adopting in Phase / Veyra" section mapping each app file to the package export;
- a CHANGELOG link, once Changesets creates it.

## 4. Quick wins (in order)

1. F1: fix the race (small change, real bug).
2. F5: `signOut` surfaces errors.
3. F7: export the context type.
4. F8: make the failure test meaningful.

## 5. Strengths

- **Enforced boundaries:** four entry points, a `"use client"` banner, and a CI check that fails if `next/headers` reaches a browser entry. Proven with a mutation test.
- **The package is checked as the apps install it:** `check:package` packs the tarball and runs publint and attw. It then builds a Next.js app against the tarball and checks that `NEXT_PUBLIC_*` values are inlined from inside the package.
- **Security-minded redirect handling:** URL-based parsing instead of `startsWith`, with adversarial tests.
- **Friendly failure modes:** clear errors when Supabase isn't configured, and a provider that renders signed out instead of throwing.
- **Release flow** matching `@josefinaestevez/ui`: Changesets, trusted publishing, pinned dependencies.

## 6. Proposed plan

- **Batch A (fixes, one PR):** F1, F5, F7, F8. Includes a patch changeset.
- **Batch B (adoption API, one PR):** F2, plus moving `authCookieOptions` into the package. Minor changeset.
- **Batch C (server helpers, one PR each):** F3 `./supabase/proxy`, then F4 the callback handler. Each adds fixture coverage.
- **Batch D (polish):** F6, F9, F10.
