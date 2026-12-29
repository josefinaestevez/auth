/**
 * What `getUser()` says about the visitor: signed in, signed out, or unknown because Supabase couldn't answer
 * (offline, an outage, a rate limit).
 */
export type SessionState = "signedIn" | "signedOut" | "unknown";

/** Statuses Supabase gives a session that is missing, expired, revoked or malformed. */
const NO_SESSION_STATUSES = [400, 401, 403, 404];

/**
 * Reads a `getUser()` answer. Send a visitor to sign in only on "signedOut": on "unknown" the session may be
 * fine, and an outage would bounce signed-in readers between a private page and the sign-in page.
 *
 * An account whose email isn't confirmed counts as signed out (see `isConfirmed`).
 */
export function sessionState({ user, error }: { user: unknown; error: unknown }): SessionState {
  if (user) return isConfirmed(user) ? "signedIn" : "signedOut";
  if (!error) return "signedOut";
  // By name, as Supabase's own isAuthSessionMissingError does, so that this entry doesn't load supabase-js.
  const { name, status } = error as { name?: unknown; status?: unknown };
  if (name === "AuthSessionMissingError") return "signedOut";
  return NO_SESSION_STATUSES.includes(status as number) ? "signedOut" : "unknown";
}

/**
 * Whether the account's email is confirmed. Supabase gives an unconfirmed account no session while its "Confirm
 * email" setting is on; this is a second check. Accounts without an email (phone, anonymous) are never confirmed.
 */
export function isConfirmed(user: unknown): boolean {
  if (typeof user !== "object" || user === null) return false;
  return Boolean((user as { email_confirmed_at?: unknown }).email_confirmed_at);
}

/** The user if their email is confirmed, else null, so an unconfirmed account reads as signed out. */
export function confirmedUser<T>(user: T | null | undefined): T | null {
  return user && isConfirmed(user) ? user : null;
}
