// Like real-client.test.tsx, for the server helpers: only `fetch` is stubbed.
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAuthCallbackHandler } from "../src/supabase/callback";
import { applySession, refreshSession, updateSession } from "../src/supabase/proxy";

const COOKIE = "sb-project-auth-token";
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function session(secondsLeft: number) {
  const expires_at = Math.floor(Date.now() / 1000) + secondsLeft;
  const access_token = [{ alg: "HS256", typ: "JWT" }, { sub: "user-1", exp: expires_at }, "signature"]
    .map(base64url)
    .join(".");
  const user = { id: "user-1" };
  return { access_token, refresh_token: "refresh", expires_at, expires_in: 3600, token_type: "bearer", user };
}
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
const request = (path: string, cookie: string) =>
  new NextRequest(`https://app.example${path}`, { headers: { cookie } });
const expired = () => request("/journal", `${COOKIE}=base64-${base64url(session(-10))}`);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("the callback stores the session and clears the PKCE verifier", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => json(session(3600)))
  );
  const verifier = `${COOKIE}-code-verifier=base64-${base64url("verifier")}`;
  const response = await createAuthCallbackHandler()(request("/auth/callback?code=abc&next=/journal", verifier));
  expect(response.headers.get("location")).toBe("/journal");
  expect(response.cookies.get(COOKIE)).toMatchObject({ value: expect.stringMatching(/^base64-/), secure: true });
  expect(response.cookies.get(`${COOKIE}-code-verifier`)).toMatchObject({ value: "", maxAge: 0 });
});

it("updateSession renews an expired session", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => json(String(input).includes("/token") ? session(3600) : { id: "user-1" }))
  );
  const response = await updateSession(expired());
  expect(response.cookies.get(COOKIE)).toMatchObject({ value: expect.stringMatching(/^base64-/), secure: true });
  expect(response.headers.get("cache-control")).toContain("no-store");
});

it("updateSession lets the request through at the deadline when Supabase is unreachable", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("fetch failed")))
  );
  const done = vi.fn();
  const response = updateSession(expired()).then((value) => {
    done();
    return value;
  });
  await vi.advanceTimersByTimeAsync(2499);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalled();
  // The session isn't cleared: the next request can still renew it.
  expect((await response).headers.getSetCookie()).toEqual([]);
});

const confirmed = { id: "user-1", email_confirmed_at: "2026-01-01T00:00:00Z" };
const answers = (user: () => Response) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => (String(input).includes("/token") ? json(session(3600)) : user()))
  );

it("refreshSession reports the user and gives the refreshed cookies to the request and to any response", async () => {
  answers(() => json(confirmed));
  const incoming = expired();
  const before = incoming.cookies.get(COOKIE)?.value;
  const refreshed = await refreshSession(incoming);
  expect(refreshed).toMatchObject({ state: "signedIn", user: { id: "user-1" } });
  expect(incoming.cookies.get(COOKIE)?.value).not.toBe(before);
  expect(incoming.headers.get("cookie")).toContain(incoming.cookies.get(COOKIE)?.value);

  const redirect = applySession(NextResponse.redirect("https://app.example/journal"), refreshed);
  expect(redirect.cookies.get(COOKIE)).toMatchObject({ value: incoming.cookies.get(COOKIE)?.value, secure: true });
  expect(redirect.headers.get("cache-control")).toContain("no-store");
});

it.each([
  ["has no session", () => request("/journal", "theme=dark"), () => json(confirmed), "signedOut"],
  ["has a revoked session", expired, () => new Response('{"code":"session_not_found"}', { status: 403 }), "signedOut"],
  ["hasn't confirmed the email", expired, () => json({ id: "user-1" }), "signedOut"],
  ["is rate limited", expired, () => new Response("{}", { status: 429 }), "unknown"],
])("refreshSession: a visitor who %s", async (_case, incoming, user, state) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  answers(user);
  expect(await refreshSession(incoming())).toMatchObject({ state, user: null });
});

it("refreshSession leaves the request alone when Supabase answers after the deadline", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return json(String(input).includes("/token") ? session(3600) : confirmed);
    })
  );
  const incoming = expired();
  const before = incoming.headers.get("cookie");
  const pending = refreshSession(incoming);
  await vi.advanceTimersByTimeAsync(2500);
  const refreshed = await pending;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(refreshed).toEqual({ state: "unknown", user: null, cookies: [], headers: {} });
  expect(incoming.headers.get("cookie")).toBe(before);
});
