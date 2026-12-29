# CLAUDE.md

`@josefinaestevez/auth`: shared Supabase authentication package for Veyra and Marea (formerly Phase). See `README.md`.

## Stack

- TypeScript (strict), React 19.
- Supabase: `@supabase/ssr` and `@supabase/supabase-js` as peer dependencies.
- Built with tsup, tested with Vitest (node environment; `AuthProvider` tests use jsdom).
- Releases with Changesets, published to npm from `.github/workflows/release.yml` (same setup as `@josefinaestevez/ui`).

## Run, test, build

```sh
npm install
npm run build       # tsup (clears dist/ first)
npm test            # vitest run
npm run test:coverage  # vitest with coverage (CI; fails below the thresholds in vitest.config.mts)
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm run format      # prettier --write .
npm run format:check  # prettier --check . (also runs in CI)
npm run check:package  # pack, publint, attw, bundle boundaries, then build fixtures/next-app against the tarball
```

- Build: `tsup.config.ts` emits ESM and type declarations. All entries build together and share chunks. `"use client"` is at the top of `src/react.ts`, which esbuild keeps at the top of `dist/react.js`; `check:package` fails if that is lost.
- Lint: ESLint 10 flat config (`eslint.config.js`) with typescript-eslint and react-hooks.
- CI: `.github/workflows/ci.yml` runs lint, `format:check`, type check, tests with coverage, build and `check:package` on every PR. The Release workflow runs `check:package` in a separate read-only job before publishing.
- `check:package` (`scripts/check-package.sh`) checks the package as the apps install it: `npm pack`, `publint --strict`, `attw --profile esm-only` (ESM-only, so the CommonJS resolutions are expected to fail), that `dist/react.js` starts with `"use client"` and that no browser entry (`index`, `react`, `supabase/client`) or chunk it imports reaches `next/headers`. Then it installs the tarball into a temporary copy of `fixtures/next-app`, type-checks and builds it, and checks that `NEXT_PUBLIC_SUPABASE_URL` is inlined into the browser bundle. The fixture has its own `package-lock.json`; after changing its `package.json`, run `npm install --package-lock-only --ignore-scripts` in `fixtures/next-app`. It needs network access.
- Dependencies are pinned exactly (`.npmrc`: `save-exact=true`).
- Supported versions: `engines.node` matches `.nvmrc` (`@types/node` follows it, so the type check only accepts APIs that exist there). Peer ranges cover only what the fixture builds against: `next` `>=16.0.0 <17` and `@supabase/ssr` `>=0.12.0 <0.13` (a 0.x minor can break, so it counts as a major). Widen a range, and bump the fixture with it, only after `check:package` passes on the new version.
- Workflows read Node from `.nvmrc` and pin npm exactly (`npm install -g npm@11.21.3`, in `ci.yml` and both `release.yml` jobs; bump them together). Every dependency install there is `npm ci --ignore-scripts` (the global npm install is npm itself, not a dependency), so no dependency's install script runs next to the release job's publish token; a local `npm install` still runs them, and a new dependency that needs one must be checked first. The Release workflow versions with `npm run version-packages` (`changeset version` plus a `package-lock.json` sync). Releases carry npm provenance (checked against `repository`). Dependabot waits 7 days (`cooldown`) and leaves `@types/node` majors for a Node bump.
- Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (falls back to the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`).

## Structure

```
src/index.ts              "." entry: isomorphic helpers only (config, safeRedirectPath)
src/config.ts             getSupabaseConfig() / requireSupabaseConfig()
src/cookie-options.ts     authCookieOptions() and the Secure cookie rule every helper uses
src/supabase/client.ts    "./supabase/client" entry: createBrowserClient
src/supabase/server.ts    "./supabase/server" entry: createServerClient (next/headers)
src/supabase/proxy.ts     "./supabase/proxy" entry: updateSession
src/supabase/callback.ts  "./supabase/callback" entry: createAuthCallbackHandler
src/react.ts              "./react" entry: AuthProvider / useAuth
src/contexts/             AuthProvider implementation
src/safe-redirect.ts      safeRedirectPath() for auth callback next= params
src/session-state.ts      sessionState() / confirmedUser(): reads a getUser() answer
scripts/check-package.sh  npm run check:package
fixtures/next-app/        Next.js app built against the packed package
tests/                    Vitest tests (*.test.ts, *.test.tsx)
```

## Conventions

- Entry points keep server-only code (`./supabase/server`) and client components (`./react`) out of the wrong bundles; the root entry stays isomorphic. Add new entry points to `exports` in `package.json` and to `tsup.config.ts`.
- Prettier (shared config from `project-template`: double quotes, semicolons, es5 trailing commas, 120 columns); JSDoc comments explain security-relevant behaviour.
- `noUnusedLocals` and `noUnusedParameters` are on.
- Security-sensitive helpers (redirects, sessions) need tests in `tests/`.
- Commit messages: Conventional Commits (`fix: ...`, `test: ...`, `chore: ...`).
- Every PR that changes the package needs a changeset (`npm run changeset`).

## Workflow

Claude Code commands live in `.claude/commands/`:

- `/qa-feature <description>`: run before every deploy.
- `/qa-app`: full QA pass before releases or sharing the project.
- `/codebase-audit [path]`: periodic review of code quality, security and scalability.
- `/readme [focus]`: check the README against the code and rewrite it.

Reports are saved in `docs/codebase-audit.md` and `docs/qa/`.

Findings we keep from these commands become GitHub issues labelled `P0` (exploitable now or breaks the app), `P1` or `P2`; fixes close them (`Closes #N`).
