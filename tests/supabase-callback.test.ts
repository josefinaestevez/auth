import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Options = {
  cookieOptions?: object;
  cookies: {
    getAll: () => unknown;
    setAll: (c: { name: string; value: string; options: object }[], h: Record<string, string>) => void;
  };
};

const mocks = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  createServerClient: vi.fn((_url: string, _key: string, _options: unknown) => ({
    auth: { exchangeCodeForSession: mocks.exchangeCodeForSession },
  })),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: mocks.createServerClient }));

import { createAuthCallbackHandler } from "../src/supabase/callback";

const GET = createAuthCallbackHandler();

function request(query = "", base = "https://app.example") {
  return new NextRequest(`${base}/auth/callback${query}`, {
    headers: { cookie: 'sb-project-auth-token-code-verifier="verifier"' },
  });
}
const lastOptions = () => mocks.createServerClient.mock.calls[0][2] as Options;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
  mocks.exchangeCodeForSession.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  mocks.createServerClient.mockImplementation(() => ({
    auth: { exchangeCodeForSession: mocks.exchangeCodeForSession },
  }));
});

describe("success", () => {
  it("exchanges the code with the request's cookies and sends the session on a private 303", async () => {
    mocks.exchangeCodeForSession.mockImplementationOnce(async () => {
      expect(lastOptions().cookies.getAll()).toContainEqual({
        name: "sb-project-auth-token-code-verifier",
        value: '"verifier"',
      });
      lastOptions().cookies.setAll([{ name: "sb-token", value: "session", options: { path: "/" } }], {
        "Cache-Control": "no-store",
      });
      return { error: null };
    });
    const response = await GET(request("?code=abc&next=%2Fjournal%3Ftab%3D1"));
    expect(mocks.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/journal?tab=1");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.cookies.get("sb-token")?.value).toBe("session");
  });

  it("uses the environment's settings, or an explicit config", async () => {
    await GET(request("?code=abc"));
    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "https://project.supabase.co",
      "sb_publishable_x",
      expect.anything()
    );
    await createAuthCallbackHandler({ config: { url: "https://other.supabase.co", key: "other" } })(
      request("?code=abc")
    );
    expect(mocks.createServerClient).toHaveBeenLastCalledWith("https://other.supabase.co", "other", expect.anything());
  });

  it("works with an @supabase/ssr that passes no headers to setAll", async () => {
    mocks.exchangeCodeForSession.mockImplementationOnce(async () => {
      (lastOptions().cookies.setAll as (cookies: unknown[]) => void)([
        { name: "sb-token", value: "session", options: {} },
      ]);
      return { error: null };
    });
    const response = await GET(request("?code=abc"));
    expect(response.cookies.get("sb-token")?.value).toBe("session");
  });
});

describe("return path", () => {
  it.each([
    ["/transits", "/transits"],
    ["/chart?date=2026-01-01&time=10%3A00", "/chart?date=2026-01-01&time=10%3A00"],
    ["/journal/42?tab=1#top", "/journal/42?tab=1#top"],
  ])("returns to %s", async (next, location) => {
    const response = await GET(request(`?code=abc&next=${encodeURIComponent(next)}`));
    expect(response.headers.get("location")).toBe(location);
  });

  it.each([
    "//evil.com",
    "/\\evil.com",
    "%2F%2Fevil.com",
    "/%09/evil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "",
  ])("goes to the fallback instead of following the unsafe next %s", async (next) => {
    const response = await GET(request(`?code=abc&next=${next}`));
    expect(response.headers.get("location")).toBe("/");
  });

  it("uses the first next when the parameter is repeated", async () => {
    const response = await GET(request("?code=abc&next=//evil.com&next=/chart"));
    expect(response.headers.get("location")).toBe("/");
  });

  it("uses fallbackPath when next is missing or unsafe", async () => {
    const handler = createAuthCallbackHandler({ fallbackPath: "/journal" });
    expect((await handler(request("?code=abc"))).headers.get("location")).toBe("/journal");
    expect((await handler(request("?code=abc&next=//evil.com"))).headers.get("location")).toBe("/journal");
    expect((await handler(request("?code=abc&next=/chart"))).headers.get("location")).toBe("/chart");
    expect((await handler(request("?code=abc&next=/"))).headers.get("location")).toBe("/");
  });
});

describe("errors", () => {
  it("goes to errorPath, ignoring next, when the exchange fails or throws", async () => {
    mocks.exchangeCodeForSession
      .mockResolvedValueOnce({ error: new Error("expired verifier") })
      .mockRejectedValueOnce(new Error("network"));
    for (let i = 0; i < 2; i++) {
      const response = await GET(request("?code=abc&next=/transits"));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/?auth_error=1");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    }
  });

  it("sends no cookies when the exchange fails", async () => {
    mocks.exchangeCodeForSession.mockImplementationOnce(async () => {
      lastOptions().cookies.setAll([{ name: "sb-token", value: "", options: { maxAge: 0 } }], {});
      return { error: new Error("failed") };
    });
    const response = await GET(request("?code=abc"));
    expect(response.cookies.getAll()).toEqual([]);
    expect(response.headers.get("location")).toBe("/?auth_error=1");
  });

  it("goes to errorPath without contacting Supabase when there is no code or no settings", async () => {
    const noCode = await GET(request("?error_description=private&next=/transits"));
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const noConfig = await GET(request("?code=abc"));
    for (const response of [noCode, noConfig]) expect(response.headers.get("location")).toBe("/?auth_error=1");
    expect(mocks.createServerClient).not.toHaveBeenCalled();
  });

  it("treats a null config as not configured, whatever the environment says", async () => {
    const response = await createAuthCallbackHandler({ config: null })(request("?code=abc"));
    expect(response.headers.get("location")).toBe("/?auth_error=1");
    expect(mocks.createServerClient).not.toHaveBeenCalled();
  });

  it("gives an errorPath function the checked next path", async () => {
    const GET = createAuthCallbackHandler({ errorPath: (next) => `/sign-in?next=${encodeURIComponent(next)}` });
    expect((await GET(request("?next=/chart"))).headers.get("location")).toBe("/sign-in?next=%2Fchart");
    expect((await GET(request("?next=//evil.com"))).headers.get("location")).toBe("/sign-in?next=%2F");
  });

  it("uses a custom errorPath", async () => {
    const response = await createAuthCallbackHandler({ errorPath: "/login?error=1" })(request("?next=/chart"));
    expect(response.headers.get("location")).toBe("/login?error=1");
  });
});

describe("cookie options", () => {
  it("defaults to Secure, and non-Secure on plain-http localhost", async () => {
    await GET(request("?code=abc"));
    expect(lastOptions().cookieOptions).toEqual({ secure: true });
    mocks.createServerClient.mockClear();
    await GET(request("?code=abc", "http://localhost:3000"));
    expect(lastOptions().cookieOptions).toEqual({ secure: false });
  });

  it("takes an object or a function of the request URL, merged over the default so cookies stay Secure", async () => {
    await createAuthCallbackHandler({ cookieOptions: { sameSite: "strict" } })(request("?code=abc"));
    expect(lastOptions().cookieOptions).toEqual({ secure: true, sameSite: "strict" });
    mocks.createServerClient.mockClear();
    await createAuthCallbackHandler({ cookieOptions: (url) => ({ domain: url.hostname }) })(request("?code=abc"));
    expect(lastOptions().cookieOptions).toEqual({ secure: true, domain: "app.example" });
  });

  it("lets an explicit secure win", async () => {
    await createAuthCallbackHandler({ cookieOptions: { secure: false } })(request("?code=abc"));
    expect(lastOptions().cookieOptions).toEqual({ secure: false });
  });
});
