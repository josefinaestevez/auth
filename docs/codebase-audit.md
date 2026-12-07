# Codebase audit: `@josefinaestevez/auth` 0.1.0 (unpublished)

2026-12-07, `main` at `0970fc2`, with the updated `/codebase-audit` (security and scalability). Analysis only. Replaces the 2026-12-05 report: its 10 findings are fixed (#38).

## 1. Snapshot

TypeScript (strict), React 19, `@supabase/ssr` and `@supabase/supabase-js` as peers, Next.js 15+ helpers (server client, `proxy.ts` session refresh, auth callback route), tsup (ESM, shared chunks), Vitest (92 tests), Changesets with npm trusted publishing. `check:package` packs the tarball, runs publint and attw, checks that no browser entry reaches `next/headers`, and builds a Next.js fixture against it. Lint and typecheck pass on Node 26; `npm audit`: 0 vulnerabilities.

The code is small, careful and well commented: the redirect check, the callback's 303 with a relative `Location`, `no-store` and `no-referrer`, and the provider's race handling are all deliberate and tested. The gaps are elsewhere: the package has never been published and neither app uses it yet, the session cookies are only `Secure` when the app remembers to ask, and CI and release lag behind what ui now does.

An interviewer would notice:

- 👍 Security-minded helpers with tests for the tricky cases (`//evil.com`, `/\evil.com`, failed exchanges that set no cookies).
- 👍 Bundle boundaries checked on the packed tarball, not just by convention.
- 👎 "Shared auth package used by Veyra and Phase", yet it isn't on npm and neither app imports it (A5).

## 2. Findings

| ID  | Issue | Area        | Finding                                                                                                  | Location                                             | Severity | Effort |
| --- | ----- | ----------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------- | ------ |
| A1  | #43   | Security    | Session cookies are only `Secure` when the app passes `cookieOptions`; only the callback defaults to it  | `src/supabase/proxy.ts:31`, `client.ts`, `server.ts` | Med      | S      |
| A2  | #44   | Security    | CI and the release job run dependency install scripts (the release job holds publish and write tokens)   | `.github/workflows/ci.yml:26`, `release.yml:27,46`   | Med      | S      |
| A3  | #45   | Security    | Dependabot has no cooldown and no `@types/node` major ignore                                             | `.github/dependabot.yml`                             | Low      | S      |
| A4  | #46   | Release     | Provenance is turned off with a stale "this repo is private" comment; `package.json` has no `repository` | `release.yml:62-63`, `package.json`                  | Med      | S      |
| A5  | #47   | Release     | Never published: the Version Packages PR (#24) has waited since the first changeset; apps don't use it   | #24, `README.md:28-34,113-126`                       | High     | M      |
| A6  | #48   | Scalability | `updateSession` throws on every request when Supabase isn't configured                                   | `src/supabase/proxy.ts:24`                           | Low      | S      |
| A7  | #49   | Testing     | No coverage measurement or threshold (ui has one)                                                        | `vitest.config.mts`                                  | Low      | S      |
| A8  | #50   | Scalability | Open-ended peer ranges (`@supabase/ssr >=0.5.0`, `next >=15.0.0`) accept future majors untested          | `package.json` `peerDependencies`                    | Low      | S      |
| A9  | #51   | CI          | CI hard-codes `node-version: 26` instead of `.nvmrc`, and has no `timeout-minutes`                       | `.github/workflows/ci.yml:16-25`                     | Low      | S      |

## 3. Details

### A1. `Secure` only on request

`@supabase/ssr`'s default cookie options set `path`, `sameSite: "lax"` and `maxAge`, but not `secure`. `createAuthCallbackHandler` defaults to `authCookieOptions(request.nextUrl)`; `updateSession`, `createBrowserClient` and `createServerClient` pass nothing unless the app does. The README's `proxy.ts` example (and the fixture) call `updateSession(request)` without options, so every refreshed session cookie goes out without `Secure`. On a host without HSTS, a single plain-http request (a typed URL, an old link) sends the session cookies in clear text.

Make the safe choice the default, as the callback does:

- `updateSession`: `cookieOptions ?? authCookieOptions(request.nextUrl)`.
- `createBrowserClient`: `options.cookieOptions ?? authCookieOptions(window.location)` when `window` exists.
- `createServerClient`: no URL at hand; default to `{ secure: true }` unless the request is plain-http loopback (read `x-forwarded-proto`/`host` from `headers()`), or document that it must be passed. Supabase writes from the server are rare (Server Actions), so documenting may be enough.

Test each default (production URL → `Secure`, `http://localhost` → not).

### A2. Install scripts in CI and release

Same as ui#71: the `release` job (`contents: write`, `id-token: write`) runs a plain `npm ci`, so any dependency's install script runs next to the publish credentials. Use `npm ci --ignore-scripts` in every job after checking that build, tests and `check:package` still pass (the fixture install already uses it).

### A3. Dependabot

Add `cooldown: default-days: 7` to all three ecosystems, and the `@types/node` semver-major ignore the other repos have (Node majors are bumped together with `.nvmrc` and `engines`).

### A4. Provenance

The repo is public now, so the comment is wrong and provenance can be on. npm checks the attestation against `repository`, which `package.json` lacks. Do what ui#47 did: add `"repository": { "type": "git", "url": "git+https://github.com/josefinaestevez/auth.git" }` and remove `NPM_CONFIG_PROVENANCE: "false"`. Pin npm to the exact version ui uses (`npm install -g npm@11.21.3`) in both jobs while there.

### A5. Not published, not adopted

`npm view @josefinaestevez/auth` is a 404, yet the README's Install section starts with `npm i @josefinaestevez/auth`, and the adoption table lists what each app still keeps its own copy of. Version Packages #24 (0.2.0) has been open since the first changeset. Steps:

1. Fix A1, A2 and A4 first, so the first public version has secure defaults and provenance.
2. Check the trusted publisher on npmjs.com. For a package that doesn't exist yet, npm may need a first publish from your machine before trusted publishing can be configured.
3. Merge #24, then adopt it in Phase and Veyra (one issue per app; the README's table is the checklist).

Until then, the "shared package" claim holds only in the README.

### A6. `updateSession` without settings

`getSupabaseConfig()` and `AuthProvider` support apps where accounts are optional, but `updateSession` calls `requireSupabaseConfig`, so a preview deployment without the variables answers 500 on every page the matcher covers. Return `NextResponse.next({ request })` when there is no config (and no `options.config`), matching the provider.

### A7. Coverage

Add `@vitest/coverage-v8`, a `test:coverage` script and thresholds (ui uses 95/95/95/90), and run it in CI instead of `npm test`.

### A8. Peer ranges

`>=0.5.0` accepts a future `@supabase/ssr` 1.0, and `>=15.0.0` a future Next 17, with breaking changes and no test. Cap them at the next major (`>=0.5.0 <1`, `>=15.0.0 <17`) and widen them when the fixture is checked against the new major.

### A9. CI details

`ci.yml` was missed in the move to `node-version-file: .nvmrc` (the release jobs too). Add `timeout-minutes: 15` to each job, as ui does.

## 4. Security summary

| Point                          | Status | Note                                                                                                                                       |
| ------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Secrets & config               | 🟢     | Only public `NEXT_PUBLIC_*` values; trusted publishing (no npm token); `.env*` ignored; secret scanning and push protection on             |
| Dependencies & Actions         | 🟡     | A2, A3. `npm audit` 0; third-party actions pinned by SHA; checkouts don't keep the token (except the release job, which pushes); CodeQL on |
| Authentication & authorization | 🟡     | A1. Sessions verified with `getUser()`, not the unverified local session; authorization (RLS) belongs to the apps                          |
| Untrusted input                | 🟢     | `next=` goes through `safeRedirectPath` (URL-parsed, origin-checked); the callback never echoes the error reason                           |
| Browser hardening              | 🟢     | Callback: `private, no-store`, `no-referrer`, 303 with relative `Location`; `@supabase/ssr` cache headers forwarded by the proxy           |
| Errors & data exposure         | 🟢     | Failed exchanges set no cookies and redirect without detail; `signOut` surfaces Supabase's error instead of reporting success              |

Session cookies are readable by JavaScript (`httpOnly: false`): `@supabase/ssr` needs that for the browser client. The defence is the apps' CSP and React's escaping, so keep a strict CSP in Phase and Veyra.

## 5. Quick wins

1. A4 (two lines) · 2. A2 · 3. A3 · 4. A9 · 5. A6

## 6. Strengths

- `safeRedirectPath` parses against a base and compares origins instead of string checks, with tests for the known bypasses.
- The callback collects cookies on a separate response and sends them only on success.
- `AuthProvider` handles the hard ordering cases: a late `getUser()` never overwrites a newer sign-in or sign-out, an unreachable Supabase keeps the server's user, a pending after-sign-in callback is cancelled on unmount.
- `updateSession` replays every `setAll` call onto the final response, so chunked cookies and cache headers survive.
- `check:package` checks the package as it ships: tarball, publint, attw, `"use client"`, browser bundles free of `next/headers`, and a Next.js build with the env inlined.

## 7. Proposed plan

| Batch                       | Findings       | Release                      |
| --------------------------- | -------------- | ---------------------------- |
| 1. Secure defaults          | A1, A6         | minor (behaviour change)     |
| 2. Supply chain and CI      | A2, A3, A4, A9 | none (CI and metadata)       |
| 3. Coverage and peer ranges | A7, A8         | patch (peer ranges)          |
| 4. First release            | A5             | 0.2.0 (#24), then app issues |
