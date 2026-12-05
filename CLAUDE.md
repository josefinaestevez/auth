# CLAUDE.md

`@josefinaestevez/auth`: shared Supabase authentication package used by Veyra and Phase. See `README.md`.

## Stack

- TypeScript (strict), React 19.
- Supabase: `@supabase/ssr` and `@supabase/supabase-js` as peer dependencies.
- Built with tsup, tested with Vitest (node environment).

## Run, test, build

```sh
npm install
npm run build       # tsup
npm test            # vitest run
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm run check:exports  # every file in package.json "exports" exists in dist/ (after build)
```

- Build: `tsup.config.ts` emits ESM and type declarations. The React entry gets a `"use client"` banner, because bundling drops module directives.
- Lint: ESLint 10 flat config (`eslint.config.js`) with typescript-eslint and react-hooks.
- CI: `.github/workflows/ci.yml` runs lint, type check, tests, build and `check:exports`.
- Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (falls back to the legacy `NEXT_PUBLIC_SUPABASE_ANON_KEY`).

## Structure

```
src/index.ts              "." entry: isomorphic helpers only (config, safeRedirectPath)
src/config.ts             getSupabaseConfig() / requireSupabaseConfig()
src/supabase/client.ts    "./supabase/client" entry: createBrowserClient
src/supabase/server.ts    "./supabase/server" entry: createServerClient (next/headers)
src/react.ts              "./react" entry: AuthProvider / useAuth
src/contexts/             AuthProvider implementation
src/safe-redirect.ts      safeRedirectPath() for auth callback next= params
scripts/check-exports.mjs Checks the build output against package.json "exports"
tests/                    Vitest tests (*.test.ts)
```

## Conventions

- Entry points keep server-only code (`./supabase/server`) and client components (`./react`) out of the wrong bundles; the root entry stays isomorphic. Add new entry points to `exports` in `package.json` and to `tsup.config.ts`.
- Double quotes and semicolons; JSDoc comments explain security-relevant behaviour.
- `noUnusedLocals` and `noUnusedParameters` are on.
- Security-sensitive helpers (redirects, sessions) need tests in `tests/`.
- Commit messages: Conventional Commits (`chore: ...`). TODO: confirm (only one commit so far).

## Workflow

Claude Code commands live in `.claude/commands/`:

- `/qa-feature <description>`: run before every deploy.
- `/qa-app`: full QA pass before releases or sharing the project.
- `/code-review [path]`: periodic code-quality review.

Reports are saved in `docs/code-review.md` and `docs/qa/`.
