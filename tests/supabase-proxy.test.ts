import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type SetAll = (cookies: { name: string; value: string; options: object }[], headers: Record<string, string>) => void;
type Options = { cookieOptions?: object; cookies: { getAll: () => unknown; setAll: SetAll } };

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
  createServerClient: vi.fn((_url: string, _key: string, _options: unknown) => ({
    auth: { getUser: mocks.getUser },
  })),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.createServerClient }));

import { updateSession } from "../src/supabase/proxy";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  // Puts back console spies even when an assertion failed before their mockRestore().
  vi.restoreAllMocks();
});

const request = () => new NextRequest("https://app.example/journal", { headers: { cookie: "sb-token=old" } });
const lastOptions = () => mocks.createServerClient.mock.calls[0][2] as Options;

it("creates a client from the environment and verifies the session with getUser()", async () => {
  await updateSession(request());
  expect(mocks.createServerClient).toHaveBeenCalledWith(
    "https://project.supabase.co",
    "sb_publishable_x",
    expect.anything()
  );
  expect(mocks.getUser).toHaveBeenCalledOnce();
});

it("uses an explicit config and passes cookieOptions through", async () => {
  await updateSession(request(), {
    config: { url: "https://other.supabase.co", key: "other" },
    cookieOptions: { secure: false },
  });
  expect(mocks.createServerClient).toHaveBeenCalledWith("https://other.supabase.co", "other", expect.anything());
  expect(lastOptions().cookieOptions).toEqual({ secure: false });
});

it("reads the request's cookies", async () => {
  await updateSession(request());
  expect(lastOptions().cookies.getAll()).toEqual([{ name: "sb-token", value: "old" }]);
});

it("returns a pass-through response when nothing was refreshed", async () => {
  const response = await updateSession(request());
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(response.cookies.getAll()).toEqual([]);
});

it("sets refreshed cookies and cache headers on the response and the request", async () => {
  const req = request();
  mocks.getUser.mockImplementationOnce(async () => {
    lastOptions().cookies.setAll([{ name: "sb-token", value: "new", options: { path: "/", httpOnly: true } }], {
      "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
    });
    return { data: { user: null }, error: null };
  });
  const response = await updateSession(req);
  expect(response.cookies.get("sb-token")).toMatchObject({ value: "new", path: "/", httpOnly: true });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(req.cookies.get("sb-token")?.value).toBe("new");
});

it("keeps cookies and headers from an earlier setAll call", async () => {
  mocks.getUser.mockImplementationOnce(async () => {
    const { setAll } = lastOptions().cookies;
    setAll([{ name: "sb-token", value: "new", options: { path: "/" } }], { "Cache-Control": "no-store" });
    setAll([{ name: "sb-token.1", value: "", options: { path: "/", maxAge: 0 } }], {});
    return { data: { user: null }, error: null };
  });
  const response = await updateSession(request());
  expect(response.cookies.get("sb-token")?.value).toBe("new");
  expect(response.cookies.get("sb-token.1")).toBeDefined();
  expect(response.headers.get("cache-control")).toBe("no-store");
});

it("works with an @supabase/ssr that passes no headers to setAll", async () => {
  mocks.getUser.mockImplementationOnce(async () => {
    (lastOptions().cookies.setAll as (cookies: unknown[]) => void)([
      { name: "sb-token", value: "new", options: { path: "/" } },
    ]);
    return { data: { user: null }, error: null };
  });
  const response = await updateSession(request());
  expect(response.cookies.get("sb-token")?.value).toBe("new");
});

it("passes the request through untouched when Supabase isn't configured, warning once", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await updateSession(request());
  const response = await updateSession(request());
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0]?.[0]).toMatch(/not configured/);
  warn.mockRestore();
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(response.cookies.getAll()).toEqual([]);
  expect(mocks.createServerClient).not.toHaveBeenCalled();
});

it("logs the missing configuration as an error in production", async () => {
  // A fresh module, since the warning is logged once per process.
  vi.resetModules();
  const { updateSession: fresh } = await import("../src/supabase/proxy");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  await fresh(request());
  expect(error).toHaveBeenCalledOnce();
  expect(error.mock.calls[0]?.[0]).toMatch(/not configured/);
  error.mockRestore();
});

it("still uses an explicit config when the environment has none", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  await updateSession(request(), { config: { url: "https://other.supabase.co", key: "other" } });
  expect(mocks.createServerClient).toHaveBeenCalledWith("https://other.supabase.co", "other", expect.anything());
});

it("defaults to Secure cookies, and non-Secure on plain-http localhost", async () => {
  await updateSession(request());
  expect(lastOptions().cookieOptions).toEqual({ secure: true });
  mocks.createServerClient.mockClear();
  await updateSession(new NextRequest("http://localhost:3000/journal"));
  expect(lastOptions().cookieOptions).toEqual({ secure: false });
});

it("merges cookieOptions over the default, so only an explicit secure turns it off", async () => {
  await updateSession(request(), { cookieOptions: { domain: "app.example", secure: undefined } });
  expect(lastOptions().cookieOptions).toEqual({ secure: true, domain: "app.example" });
});

it("is Secure in production even for a plain-http localhost request (a TLS proxy in front)", async () => {
  vi.stubEnv("NODE_ENV", "production");
  await updateSession(new NextRequest("http://localhost:3000/journal"));
  expect(lastOptions().cookieOptions).toEqual({ secure: true });
});

it("passes the request through and logs when getUser() throws", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const error = new Error("unexpected");
  mocks.getUser.mockRejectedValueOnce(error);
  const response = await updateSession(request());
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(log).toHaveBeenCalledWith(expect.stringContaining("could not be refreshed"), error);
});
