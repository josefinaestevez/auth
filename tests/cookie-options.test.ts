import { afterEach, expect, it, vi } from "vitest";
import { authCookieOptions, resolveCookieOptions } from "../src/cookie-options";

it.each([
  ["http://localhost:3000", false],
  ["http://127.0.0.1:3000", false],
  ["http://[::1]:3000", false],
  ["https://localhost:3000", true],
  ["https://app.example", true],
  ["http://192.168.1.20:3000", false],
  ["http://app.test", false],
])("sets the secure cookie flag for %s to %s, as the helpers do", (url, secure) => {
  expect(authCookieOptions(new URL(url))).toEqual({ secure });
  expect(resolveCookieOptions(new URL(url))).toEqual({ secure });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const https = { protocol: "https:" };
const http = { protocol: "http:" };

it("is Secure over https and, outside production, not over plain http on any host", () => {
  expect(resolveCookieOptions(https)).toEqual({ secure: true });
  expect(resolveCookieOptions(http)).toEqual({ secure: false });
  expect(resolveCookieOptions({ protocol: "HTTP:" })).toEqual({ secure: false });
});

it("is always Secure in production unless the caller turns it off", () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(resolveCookieOptions(http)).toEqual({ secure: true });
  expect(resolveCookieOptions(http, { secure: false })).toEqual({ secure: false });
});

it("keeps the caller's other options and treats secure: undefined as not set", () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(resolveCookieOptions(https, { domain: "app.example", secure: undefined })).toEqual({
    domain: "app.example",
    secure: true,
  });
  const strict: { sameSite: "strict"; secure?: boolean } = { sameSite: "strict" };
  expect(resolveCookieOptions(https, strict)).toEqual({ sameSite: "strict", secure: true });
});

it("authCookieOptions ignores case and needs no hostname", () => {
  expect(authCookieOptions({ protocol: "HTTP:" })).toEqual({ secure: false });
});

it("authCookieOptions is always Secure in production", () => {
  vi.stubEnv("NODE_ENV", "production");
  expect(authCookieOptions({ protocol: "http:", hostname: "localhost" })).toEqual({ secure: true });
});

it("works without a process global (a bundle without Next.js)", () => {
  vi.stubGlobal("process", undefined);
  try {
    expect(resolveCookieOptions({ protocol: "https:" })).toEqual({ secure: true });
    expect(authCookieOptions({ protocol: "http:", hostname: "localhost" })).toEqual({ secure: false });
  } finally {
    vi.unstubAllGlobals();
  }
});
