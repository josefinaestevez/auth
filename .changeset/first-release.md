---
"@josefinaestevez/auth": minor
---

First published release. The package now builds and works in Next.js apps:

- Entry points: `.` (`getSupabaseConfig`, `requireSupabaseConfig`, `safeRedirectPath`), `./supabase/client` (`createBrowserClient`), `./supabase/server` (`createServerClient`) and `./react` (`AuthProvider`, `useAuth`, marked `"use client"`). `AuthProvider` moved from the root entry to `./react`, so server code can't reach client bundles.
- `createBrowserClient` and `createServerClient` no longer call themselves; they read `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, falling back to `NEXT_PUBLIC_SUPABASE_ANON_KEY`, accept an explicit config, and throw a clear error when Supabase isn't configured.
- `AuthProvider` no longer stays loading when the user can't be fetched, reports signed out when Supabase isn't configured, and cancels a pending after-sign-in callback on unmount.
