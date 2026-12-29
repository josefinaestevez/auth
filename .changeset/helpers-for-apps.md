---
"@josefinaestevez/auth": minor
---

Helpers for apps that protect pages or build their own proxy response:

- `sessionState({ user, error })`, `confirmedUser(user)` and `isConfirmed(user)` on the root entry. `sessionState` tells "signed out" from "Supabase couldn't answer", so an outage doesn't send signed-in readers to sign in. An account whose email isn't confirmed counts as signed out.
- `refreshSession(request, options?)` and `applySession(response, session)` on `./supabase/proxy`. `refreshSession` returns `{ state, user, cookies, headers }` and leaves the response to the app; `updateSession` is now a wrapper around the two.
- The auth callback's `errorPath` can be a function of the checked `next` path.
- `config: null` in the callback and proxy helpers means "not configured", for apps that check their settings themselves.
- `signOut({ scope })` in `useAuth()`: `"local"` signs out of this device only. Without it, every device, as before.
