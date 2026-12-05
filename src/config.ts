/** The Supabase project URL and its public (publishable or anon) key. */
export interface SupabaseConfig {
  url: string;
  key: string;
}

/**
 * Reads the Supabase settings from the environment, or returns null if either is missing,
 * so apps where accounts are optional can hide sign-in.
 *
 * Prefers `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and falls back to the legacy
 * `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Each variable is read with its full literal name so
 * Next.js can inline it into browser bundles.
 */
export function getSupabaseConfig(): SupabaseConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}

/** Returns `config`, or the environment's settings, and throws a clear error if neither is set. */
export function requireSupabaseConfig(config: SupabaseConfig | null = getSupabaseConfig()): SupabaseConfig {
  if (!config) {
    throw new Error(
      "Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY " +
        "(or the legacy NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }
  return config;
}
