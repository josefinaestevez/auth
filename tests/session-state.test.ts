import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { confirmedUser, sessionState } from "../src/session-state";

const confirmed = { id: "user-1", email_confirmed_at: "2026-01-01T00:00:00Z" };
const unconfirmed = { id: "user-1", email_confirmed_at: null };

it.each([
  ["a confirmed user", confirmed, null, "signedIn"],
  ["an unconfirmed user", unconfirmed, null, "signedOut"],
  ["a user that isn't an object", "user-1", null, "signedOut"],
  ["no user and no error", null, null, "signedOut"],
  ["no session", null, new AuthSessionMissingError(), "signedOut"],
  ["an expired session", null, new AuthApiError("expired", 401, "bad_jwt"), "signedOut"],
  ["a revoked session", null, new AuthApiError("gone", 403, "session_not_found"), "signedOut"],
  ["a rate limit", null, new AuthApiError("slow down", 429, "over_request_rate_limit"), "unknown"],
  ["a server error", null, new AuthApiError("broken", 500, undefined), "unknown"],
  ["an unreachable Supabase", null, new AuthRetryableFetchError("fetch failed", 0), "unknown"],
  ["an unexpected error", null, new Error("?"), "unknown"],
])("reads %s", (_case, user, error, state) => {
  expect(sessionState({ user, error })).toBe(state);
});

it("confirmedUser keeps only a user with a confirmed email", () => {
  expect(confirmedUser(confirmed)).toBe(confirmed);
  expect(confirmedUser(unconfirmed)).toBeNull();
  expect(confirmedUser(null)).toBeNull();
  expect(confirmedUser(undefined)).toBeNull();
});
