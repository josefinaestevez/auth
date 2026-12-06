import { afterEach, beforeEach, expect, it, vi } from "vitest";

type CookieMethods = {
  getAll: () => unknown;
  setAll: (cookies: { name: string; value: string; options: object }[]) => void;
};

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(
    (_url: string, _key: string, _options: { cookies: CookieMethods; [key: string]: unknown }) => ({ kind: "server" })
  ),
  cookieStore: { getAll: vi.fn(() => [{ name: "sb-token", value: "t" }]), set: vi.fn() },
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.createServerClient }));
vi.mock("next/headers", () => ({ cookies: async () => mocks.cookieStore }));

import { createServerClient } from "../src/supabase/server";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

async function cookieMethods() {
  await createServerClient();
  const [url, key, options] = mocks.createServerClient.mock.calls[0];
  expect([url, key]).toEqual(["https://project.supabase.co", "sb_publishable_x"]);
  return options.cookies;
}

it("reads every request cookie", async () => {
  const cookies = await cookieMethods();
  expect(cookies.getAll()).toEqual([{ name: "sb-token", value: "t" }]);
});

it("writes every cookie Supabase sets, with its options", async () => {
  const cookies = await cookieMethods();
  cookies.setAll([
    { name: "a", value: "1", options: { path: "/" } },
    { name: "b", value: "", options: { maxAge: 0 } },
  ]);
  expect(mocks.cookieStore.set.mock.calls).toEqual([
    ["a", "1", { path: "/" }],
    ["b", "", { maxAge: 0 }],
  ]);
});

it("ignores the error Next.js throws when a Server Component sets cookies", async () => {
  mocks.cookieStore.set.mockImplementationOnce(() => {
    throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
  });
  const cookies = await cookieMethods();
  expect(() => cookies.setAll([{ name: "a", value: "1", options: {} }])).not.toThrow();
});

it("passes options through, but keeps its own cookie handlers", async () => {
  await createServerClient(undefined, { cookieOptions: { secure: false }, auth: { detectSessionInUrl: false } });
  const [, , options] = mocks.createServerClient.mock.calls[0];
  expect(options).toMatchObject({ cookieOptions: { secure: false }, auth: { detectSessionInUrl: false } });
  expect(options.cookies.getAll()).toEqual([{ name: "sb-token", value: "t" }]);
});

it("throws before reading cookies when Supabase isn't configured", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
  await expect(createServerClient()).rejects.toThrow(/Supabase is not configured/);
  expect(mocks.createServerClient).not.toHaveBeenCalled();
});
