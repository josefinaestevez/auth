import { afterEach, describe, expect, it, vi } from "vitest";
import { getSupabaseConfig, requireSupabaseConfig } from "../src/config";

const url = "https://project.supabase.co";

afterEach(() => vi.unstubAllEnvs());

function stubEnv(env: Record<string, string | undefined>) {
  for (const name of [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ]) {
    vi.stubEnv(name, env[name] ?? "");
  }
}

describe("getSupabaseConfig", () => {
  it("prefers the publishable key", () => {
    stubEnv({
      NEXT_PUBLIC_SUPABASE_URL: url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
    });
    expect(getSupabaseConfig()).toEqual({ url, key: "sb_publishable_x" });
  });

  it("falls back to the legacy anon key", () => {
    stubEnv({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon" });
    expect(getSupabaseConfig()).toEqual({ url, key: "anon" });
  });

  it.each([
    ["no URL", { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" }],
    ["no key", { NEXT_PUBLIC_SUPABASE_URL: url }],
    ["nothing", {}],
  ])("returns null with %s", (_case, env) => {
    stubEnv(env);
    expect(getSupabaseConfig()).toBeNull();
  });
});

describe("requireSupabaseConfig", () => {
  it("returns an explicit config without reading the environment", () => {
    stubEnv({});
    expect(requireSupabaseConfig({ url, key: "k" })).toEqual({ url, key: "k" });
  });

  it("throws a message naming the variables when nothing is configured", () => {
    stubEnv({});
    expect(() => requireSupabaseConfig()).toThrow(/NEXT_PUBLIC_SUPABASE_URL.*NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
  });
});
