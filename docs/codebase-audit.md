# Codebase audit: `@josefinaestevez/auth` 0.2.0

2026-12-29, `main` at `10eafdd`. Analysis only. Replaces the 2026-12-07 report, whose findings are fixed except the adoption half of A5 ([#47](https://github.com/josefinaestevez/auth/issues/47)).

## 1. Snapshot

TypeScript (strict), React 19 and Next.js 16 helpers over `@supabase/ssr` 0.12: about 460 lines in 10 source files, 119 tests, 100% line coverage. Lint, format, type check, tests and `check:package` pass; `npm audit` reports 0 vulnerabilities. 0.2.0 is on npm with a provenance attestation.

The code is small, careful and well commented, and release and CI are in good shape. The problems are where the package meets the outside world. Every unit test replaces Supabase with a mock, and running the helpers against the real client showed two behaviours the mocks hide (B1, B2). Meanwhile Marea and Veyra have kept improving their own copies, so the package can no longer replace them as it is (B3). I found nothing exploitable: both apps check access on the server, not from this React state.

An interviewer would notice:

- 👍 A redirect check, callback and cookie defaults with a reason and a test for each tricky case.
- 👍 The package is tested as an app installs it, and published from a separate job that runs none of the checks.
- 👎 "Shared" auth that no app imports, and whose `updateSession` neither app could adopt today.

## 2. Findings

| ID  | Issue | Area        | Finding                                                                                          | Location                                               | Severity | Effort |
| --- | ----- | ----------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------ | -------- | ------ |
| B1  | #64   | Correctness | On a fresh load the stored session wins over `getUser()`, the opposite of what the comments say  | `src/contexts/AuthProvider.tsx:74,94`                  | Med      | M      |
| B2  | #65   | Reliability | `updateSession` can hold a request for about 25 seconds when Supabase is unreachable             | `src/supabase/proxy.ts:66`                             | High     | S      |
| B3  | #66   | API design  | The helpers no longer cover what Marea and Veyra do, so adopting them would lose behaviour       | `src/supabase/proxy.ts:30`, `callback.ts:14`, provider | High     | L      |
| B4  | #64   | Correctness | The auth modal stays open after sign-in without a callback, and any auth event runs the callback | `src/contexts/AuthProvider.tsx:96`                     | Med      | S      |
| B5  | #67   | Testing     | No test uses the real Supabase client                                                            | `tests/`                                               | Med      | M      |
| B6  | #68   | Packaging   | The `@supabase/supabase-js` peer range accepts versions that can't be installed                  | `package.json` `peerDependencies`                      | Low      | S      |
| B7  | #68   | Release     | Versioning doesn't update `package-lock.json`, which still says 0.1.0                            | `.github/workflows/release.yml:70`                     | Low      | S      |
| B8  | #69   | API design  | The exported cookie rule differs from the one the package uses                                   | `src/cookie-options.ts:12,25`                          | Low      | S      |
| B9  | #68   | Docs        | Comments and `CLAUDE.md` describe older versions of the package                                  | see details                                            | Low      | S      |

## 3. Details

### B1. The stored session wins over `getUser()`

The provider ignores the `getUser()` result once it has seen `SIGNED_IN` or `SIGNED_OUT`, on the assumption that such an event is newer. But when a browser client starts, `auth-js` reads the session from the cookie and announces it as `SIGNED_IN` (`_recoverAndRefresh`), before `getUser()` has answered. So on a normal page load by a signed-in user, the verified answer is thrown away.

Measured with the real client, a stored session and a server that returns the same user with a different email:

```text
before the server answers   cookie@x  (isLoadingAuth: true, a pending callback already taken)
after getUser() returns     cookie@x  (isLoadingAuth: false, the callback has run)
```

A revoked session also stays signed in on screen after Supabase has answered that it is gone, until something else makes the client drop it. Profile data changed on another device stays stale, and an after-sign-in callback registered while loading runs for the stored, unverified session. The provider's comment (`AuthProvider.tsx:92-93`) and tests cover `INITIAL_SESSION`, not this event.

Fix: let `getUser()` win unless the event brings a different session from the one being verified. One candidate:

```ts
// before
if (event === "SIGNED_IN" || event === "SIGNED_OUT") newerEventSeen = true;
// after: announcing the session that was already stored is not news
if (event === "SIGNED_OUT" || (event === "SIGNED_IN" && session?.access_token !== storedToken)) newerEventSeen = true;
```

How to read `storedToken` without a second race is the part to design. Write the test first, with the real client (B5).

### B2. A Supabase outage stalls every matched page

`updateSession` awaits `getUser()` with no limit. With an expired access token, `auth-js` retries the refresh with a growing delay for up to 30 seconds. Measured with a `fetch` that always fails: **25.4 seconds and 8 attempts** before the request went on. The README's `matcher` covers every page, so an outage at Supabase stalls the whole site for signed-in users whose token has expired, public pages included.

Marea already solved this in `proxy.ts`: it races `getUser()` against a 2.5 second deadline and lets the page decide.

```ts
// before
await supabase.auth.getUser();
// after
await Promise.race([supabase.auth.getUser(), new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
```

Also clear the timer, and catch rejections so an unexpected error passes the request through. The trade-off to document: a refresh that finishes after the deadline can't set its cookies, which can cost the user that session. Patch release, or minor if `timeoutMs` becomes an option.

### B3. The package has fallen behind the apps

[#47](https://github.com/josefinaestevez/auth/issues/47) reads as "replace each file". It no longer is:

| What the apps do                                                                       | Marea | Veyra | Package                                              |
| -------------------------------------------------------------------------------------- | ----- | ----- | ---------------------------------------------------- |
| Send signed-out visitors of private pages to sign in, using the proxy's `getUser()`    | yes   | yes   | `updateSession` discards the user                    |
| Build the proxy's response themselves (CSP nonce, language rewrite)                    | yes   | yes   | `updateSession` always returns `NextResponse.next()` |
| Tell "signed out" from "Supabase can't answer" (`session-state.ts`)                    | yes   | yes   | missing                                              |
| Treat an unconfirmed email as signed out (`confirmedUser`)                             | yes   | yes   | missing                                              |
| Choose the error page from `next` (`authFailurePath`)                                  | yes   | yes   | `errorPath` is a fixed string                        |
| Sign out of this device only (`scope: "local"`)                                        | yes   | no    | always every device, Supabase's default              |
| Download the Supabase client only for visitors with a session                          | yes   | no    | `./react` imports it statically                      |
| Cancel an after-sign-in action, keep it across an OAuth redirect (`lib/auth-modal.ts`) | no    | yes   | a single callback, lost on redirect                  |

`session-state.ts` is the clearest case for a shared package: both apps hold a near-identical copy, and Marea's says so in a comment.

Suggested shape, smallest first:

1. Export `sessionState()` and `confirmedUser()` from the root entry. Pure functions, no breaking change.
2. Add `refreshSession(request, options)` to `./supabase/proxy`, returning `{ state, user, cookies, headers }` and leaving the response to the app. `updateSession` becomes a thin wrapper around it.
3. Let `errorPath` be `string | ((next: string) => string)`, and let `signOut` take Supabase's `scope`.
4. Leave the provider for last. Marea's lazy client and Veyra's modal are app decisions, so consider dropping the modal from the package instead of growing it.

Steps 1 to 3 should let both apps adopt the server side.

### B4. The modal and its callback

The modal is closed only inside `if (session?.user && pendingCallback.current)`. After `openAuthModal()` with no callback (a plain "Sign in" button), signing in leaves `isAuthModalOpen` true. In the same branch, any event with a user runs the callback: a `TOKEN_REFRESHED` did when tried.

Veyra's own copy handles the first part (`lib/auth-modal.ts`: "The window must close after any successful sign-in").

```ts
// after
if (event === "SIGNED_IN" && session?.user) {
  setIsAuthModalOpen(false);
  const callback = pendingCallback.current;
  pendingCallback.current = null;
  if (callback) callbackTimer = setTimeout(callback, AUTH_CALLBACK_DELAY_MS);
}
```

`SIGNED_IN` also fires for the stored session (B1), so fix the two together.

### B5. Tests never meet the real client

The suites mock `@supabase/ssr` or the package's own client. That is right for the edge cases, but the mocks encode our beliefs about event order and retries, and B1 and B2 are where those beliefs were wrong. 100% line coverage didn't show it.

Add one suite that stubs only `fetch` and uses the real client: provider load with a stored session, callback exchange, proxy refresh, proxy with Supabase down. The callback and the refresh were checked this way during the audit and work: the session cookie is set `Secure`, the PKCE verifier is cleared and the refresh sends its cache headers.

### B6. Peer range for `@supabase/supabase-js`

The package accepts `^2.40.0`, but `@supabase/ssr` 0.12.0 needs `^2.108.0` and 0.12.7 needs `^2.114.0`. Installing with 2.100.0 fails with `ERESOLVE`. Raise the range to `^2.108.0`, the minimum of the oldest `ssr` we accept. Neither app is affected: Marea pins 2.120.0, and Veyra already uses `ssr` 0.12.7.

### B7. Lockfile version

`package.json` says 0.2.0 and `package-lock.json` 0.1.0, because the Release workflow runs `changeset version` alone. Copy ui's `version-packages` script (`changeset version && npm install --package-lock-only --ignore-scripts`) and point `version-script` at it.

### B8. Two cookie rules

Outside production, `authCookieOptions` (exported) marks cookies `Secure` on plain http for any host except loopback, while `resolveCookieOptions` (internal, used by every helper) follows the protocol. An app that mixes a helper with its own client gets different cookies on a LAN IP or a `.test` domain, and the browser drops the `Secure` ones. Make `authCookieOptions` follow the protocol too, keeping `hostname` accepted so callers don't break.

### B9. Stale comments

- `src/supabase/proxy.ts:19` mentions `middleware.ts` before Next.js 16, and line 49 a peer range starting at 0.5. The package now supports Next.js 16 and `ssr` 0.12 only.
- `fixtures/next-app/tsconfig.json` blames TypeScript 6; the fixture uses 7.
- `CLAUDE.md`'s structure list lacks `cookie-options.ts`, `supabase/proxy.ts` and `supabase/callback.ts`.

## 4. Quick wins

1. B2, the deadline · 2. B4, the modal · 3. B6 and B7 · 4. B3 step 1, `sessionState()` and `confirmedUser()` · 5. B9

## 5. Security summary

| Point                          | Status | Note                                                                                                                                                 |
| ------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secrets & config               | 🟢     | Only public `NEXT_PUBLIC_*` values; trusted publishing, no npm token; `.env*` ignored. No `.env.example`: the package has no env file of its own     |
| Dependencies & Actions         | 🟢     | `npm audit` 0; exact dev versions; no install scripts in CI; `release.yml` pins actions by SHA, and `ci.yml` (read-only) uses GitHub's own by tag    |
| Authentication & authorization | 🟡     | B1: the browser's user may be unverified, so use it for display only. RLS and route checks belong to the apps                                        |
| Untrusted input                | 🟢     | `next=` is URL-parsed, origin-checked and checked again once normalised (#60); no HTML is rendered                                                   |
| Browser hardening              | 🟢     | `Secure`, `SameSite=lax` cookies; callback with `no-store` and `no-referrer`. CSP and CORS belong to the apps; `HttpOnly` isn't possible (see below) |
| Errors & data exposure         | 🟢     | Failed exchanges set no cookies and give no reason in the URL. Rate limits don't apply here: Supabase Auth and the apps own the sign-in endpoints    |

Session cookies are readable by JavaScript because `@supabase/ssr`'s browser client needs them, so each app's strict CSP matters.

UI/UX and accessibility don't apply: the package renders no markup.

Scalability: beyond B2, `updateSession` costs a Supabase request per matched page for visitors with a session. Narrow the `matcher` to the pages that read the session, as both apps do in their own proxies.

## 6. Strengths

- `safeRedirectPath` compares parsed origins instead of strings, and its tests list the known bypasses.
- The callback collects cookies on a separate response and sends them only on success. Its relative `Location` keeps the browser on the origin that holds the PKCE cookie.
- `updateSession` replays every `setAll` call, so chunked cookies and cache headers survive.
- `Secure` cookies by default, with an explicit way out for plain-http deployments.
- `check:package` tests the tarball: publint, attw, bundle boundaries and a real Next.js build.
- Releases run every check in a read-only job, and only then start the job that can publish.

## 7. Proposed plan

| Batch                       | Findings         | Release     |
| --------------------------- | ---------------- | ----------- |
| 1. Behaviour with Supabase  | B1, B2, B4, B5   | patch       |
| 2. Metadata and docs        | B6, B7, B9       | patch       |
| 3. What the apps need       | B3 (1 to 3), B8  | minor       |
| 4. Adoption, server helpers | #47, one per app | none (apps) |
| 5. The provider             | B3 (4), then #47 | minor (0.x) |
