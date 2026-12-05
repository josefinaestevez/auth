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
```

- TODO: confirm the build and lint setup. `package.json` points at `dist/` and uses tsup, but there is no `tsup.config.ts`, no ESLint config and no lockfile in the repo.
- Environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

## Structure

```
src/index.ts              Public exports
src/supabase/             createBrowserClient (client.ts), createServerClient (server.ts)
src/contexts/             AuthProvider / useAuth client component
src/safe-redirect.ts      safeRedirectPath() for auth callback next= params
tests/                    Vitest tests (*.test.ts)
```

## Conventions

- Subpath exports (`./supabase/client`, `./supabase/server`) keep server-only code out of client bundles. Add new entry points to `exports` in `package.json`.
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
