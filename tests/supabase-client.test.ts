import { afterEach, beforeEach, expect, it, vi } from "vitest";

const ssr = vi.hoisted(() => ({ createBrowserClient: vi.fn(() => ({ kind: "browser" })) }));
vi.mock("@supabase/ssr", () => ssr);

import { createBrowserClient } from "../src/supabase/client";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
});
afterEach(() => {
  vi.unstubAllEnvs();
  ssr.createBrowserClient.mockClear();
});

it("creates the client with the configured URL and key", () => {
  expect(createBrowserClient()).toEqual({ kind: "browser" });
  expect(ssr.createBrowserClient).toHaveBeenCalledWith("https://project.supabase.co", "sb_publishable_x", undefined);
});

it("uses an explicit config over the environment", () => {
  createBrowserClient({ url: "https://other.supabase.co", key: "other" });
  expect(ssr.createBrowserClient).toHaveBeenCalledWith("https://other.supabase.co", "other", undefined);
});

it("passes options through to @supabase/ssr", () => {
  const options = { cookieOptions: { secure: false }, auth: { detectSessionInUrl: false } };
  createBrowserClient(undefined, options);
  expect(ssr.createBrowserClient).toHaveBeenCalledWith("https://project.supabase.co", "sb_publishable_x", options);
});

it("throws a clear error instead of passing undefined when not configured", () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  expect(() => createBrowserClient()).toThrow(/Supabase is not configured/);
  expect(ssr.createBrowserClient).not.toHaveBeenCalled();
});

it("in the browser, defaults to Secure cookies and merges cookieOptions over that", () => {
  vi.stubGlobal("window", { location: new URL("https://app.example/journal") });
  try {
    createBrowserClient(undefined, { cookieOptions: { domain: "app.example" }, auth: { detectSessionInUrl: false } });
    expect(ssr.createBrowserClient).toHaveBeenLastCalledWith("https://project.supabase.co", "sb_publishable_x", {
      cookieOptions: { secure: true, domain: "app.example" },
      auth: { detectSessionInUrl: false },
    });
    vi.stubGlobal("window", { location: new URL("http://localhost:3000/") });
    createBrowserClient();
    expect(ssr.createBrowserClient).toHaveBeenLastCalledWith("https://project.supabase.co", "sb_publishable_x", {
      cookieOptions: { secure: false },
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
