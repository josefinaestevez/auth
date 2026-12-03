# @josefinaestevez/auth

Shared Supabase authentication package used by [Veyra](https://github.com/josefinaestevez/veyra) and [Phase](https://github.com/josefinaestevez/phase).

Extracted from Veyra so both apps share one auth implementation instead of duplicating Supabase client factories, the auth context, and the auth callback logic.

## What it contains

- **Supabase client factories** — `createBrowserClient()` for the browser, `createServerClient()` for Server Components / route handlers (`src/supabase/client.ts`, `src/supabase/server.ts`).
- **Auth context** — `AuthProvider` / `useAuth` client component that tracks the user session and exposes `signIn`/`signOut` + an optional auth modal (`src/contexts/AuthProvider.tsx`).
- **Safe redirect** — `safeRedirectPath(next)` sanitizer for auth callback `next=` params (`src/safe-redirect.ts`).

## Install

```bash
npm i @josefinaestevez/auth
# peer deps
npm i @supabase/ssr @supabase/supabase-js react
```

## Usage

```ts
import { createServerClient } from "@josefinaestevez/auth/supabase/server";
```

```tsx
import { AuthProvider, useAuth } from "@josefinaestevez/auth";
```

## Environment variables

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## Scripts

```bash
npm run build   # tsup bundle
npm test        # vitest
npm run typecheck # tsc --noEmit
```
