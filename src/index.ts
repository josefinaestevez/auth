// Isomorphic helpers only: server-only code lives in ./supabase/server and client
// components in ./react, so importing this entry never pulls either into the wrong bundle.
export { getSupabaseConfig, requireSupabaseConfig, type SupabaseConfig } from "./config";
export { safeRedirectPath } from "./safe-redirect";
export { authCookieOptions } from "./cookie-options";
