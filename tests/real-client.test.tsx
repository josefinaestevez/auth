// @vitest-environment jsdom
// The other suites mock Supabase. This one stubs only `fetch`, so it checks our assumptions about the order
// of auth events and about retries against the real client.
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { AUTH_CALLBACK_DELAY_MS, AuthProvider, useAuth } from "../src/contexts/AuthProvider";

const COOKIE = "sb-project-auth-token";
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function session(email: string, id = "user-1") {
  const expires_at = Math.floor(Date.now() / 1000) + 3600;
  const access_token = [{ alg: "HS256", typ: "JWT" }, { sub: id, email, exp: expires_at }, "signature"]
    .map(base64url)
    .join(".");
  const user = { id, email };
  return { access_token, refresh_token: "refresh", expires_at, expires_in: 3600, token_type: "bearer", user };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Answers getUser() when the test says so. */
function pendingUserRequest() {
  let answer!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => (answer = resolve));
  const fetch = vi.fn(async (_input: unknown) => response);
  vi.stubGlobal("fetch", fetch);
  return { fetch, answer: (value: Response) => act(async () => answer(value)) };
}

// `isSingleton: false` gives each test a client that starts from the stored cookie, as a page load does.
const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthProvider clientOptions={{ isSingleton: false }}>{children}</AuthProvider>
);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
  document.cookie = `${COOKIE}=base64-${base64url(session("stored@example.com"))}; path=/`;
});
afterEach(() => {
  cleanup();
  document.cookie = `${COOKIE}=; path=/; max-age=0`;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a page load with a stored session", () => {
  it("ends with the user Supabase returns, not the stored one", async () => {
    const { fetch, answer } = pendingUserRequest();
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await answer(json({ id: "user-1", email: "current@example.com" }));
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(result.current.user?.email).toBe("current@example.com");
  });

  it("runs an after-sign-in callback only once Supabase has confirmed the session", async () => {
    const { fetch, answer } = pendingUserRequest();
    const { result } = renderHook(useAuth, { wrapper });
    const onSuccess = vi.fn();
    act(() => result.current.openAuthModal(onSuccess));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await act(() => new Promise((resolve) => setTimeout(resolve, AUTH_CALLBACK_DELAY_MS * 2)));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.isAuthModalOpen).toBe(true);

    await answer(json({ id: "user-1", email: "current@example.com" }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(result.current.isAuthModalOpen).toBe(false);
  });

  it("ends signed out when the session was revoked, without running the callback", async () => {
    const { fetch, answer } = pendingUserRequest();
    const { result } = renderHook(useAuth, { wrapper });
    const onSuccess = vi.fn();
    act(() => result.current.openAuthModal(onSuccess));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await answer(json({ code: "session_not_found", message: "Session not found" }, 403));
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    await act(() => new Promise((resolve) => setTimeout(resolve, AUTH_CALLBACK_DELAY_MS * 2)));
    expect(result.current.user).toBeNull();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(result.current.isAuthModalOpen).toBe(true);
  });

  it("keeps the confirmed user when the tab is shown again", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const { fetch, answer } = pendingUserRequest();
    const announced = vi.fn();
    const client = createBrowserClient("https://project.supabase.co", "sb_publishable_x", { isSingleton: false });
    client.auth.onAuthStateChange((event) => announced(event));
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await answer(json({ id: "user-1", email: "current@example.com" }));
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    announced.mockClear();
    await act(async () => void window.dispatchEvent(new Event("visibilitychange")));
    // Another client, to know that Supabase did announce the stored session again.
    await waitFor(() => expect(announced).toHaveBeenCalledWith("SIGNED_IN"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(result.current.user?.email).toBe("current@example.com");
  });

  it("keeps the server's answer over the stored session when Supabase is unreachable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("fetch failed")))
    );
    const { result } = renderHook(useAuth, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <AuthProvider initialUser={null} clientOptions={{ isSingleton: false }}>
          {children}
        </AuthProvider>
      ),
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(result.current.user).toBeNull();
  });

  it.each([
    ["is unreachable", () => Promise.reject(new TypeError("fetch failed"))],
    ["limits the rate", async () => json({ message: "Too many requests" }, 429)],
  ])("keeps the stored user when Supabase %s", async (_case, respond) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(respond));
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(result.current.user?.email).toBe("stored@example.com");
  });
});

it("closes the modal and runs the callback after a password sign-in", async () => {
  document.cookie = `${COOKIE}=; path=/; max-age=0`;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => json(session("new@example.com")))
  );
  // The default singleton: the sign-in form's client is the one the provider listens to.
  const { result } = renderHook(useAuth, {
    wrapper: ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>,
  });
  await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
  expect(result.current.user).toBeNull();
  const onSuccess = vi.fn();
  act(() => result.current.openAuthModal(onSuccess));
  const form = createBrowserClient("https://project.supabase.co", "sb_publishable_x");
  await act(() => form.auth.signInWithPassword({ email: "new@example.com", password: "x" }));
  expect(result.current.user?.email).toBe("new@example.com");
  expect(result.current.isAuthModalOpen).toBe(false);
  await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
});
