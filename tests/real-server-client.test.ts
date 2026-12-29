// Like real-client.test.tsx, for the server helpers: only `fetch` is stubbed.
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAuthCallbackHandler } from "../src/supabase/callback";
import { updateSession } from "../src/supabase/proxy";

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
