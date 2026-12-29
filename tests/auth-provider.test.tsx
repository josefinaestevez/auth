// @vitest-environment jsdom
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

type AuthListener = (event: string, session: { access_token?: string; user: { id: string } } | null) => void;

const supabase = vi.hoisted(() => {
  const state = { listener: undefined as AuthListener | undefined };
  const auth = {
    getUser: vi.fn(),
    signOut: vi.fn(async () => ({ error: null })),
    unsubscribe: vi.fn(),
    onAuthStateChange: vi.fn((listener: AuthListener) => {
      state.listener = listener;
      return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
    }),
  };
  return { auth, state, createBrowserClient: vi.fn((_config?: unknown, _options?: unknown) => ({ auth })) };
});
vi.mock("../src/supabase/client", () => ({ createBrowserClient: supabase.createBrowserClient }));

import { AUTH_CALLBACK_DELAY_MS, AuthProvider, useAuth } from "../src/contexts/AuthProvider";

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;
/** The client is ready: it announces the stored session (none) before any sign-in. */
const start = () => act(() => supabase.state.listener?.("INITIAL_SESSION", null));
const signIn = (id = "user-1") =>
  act(() => supabase.state.listener?.("SIGNED_IN", { access_token: `token-${id}`, user: { id } }));
/** Lets a test settle a getUser() promise after an auth event has already arrived. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
  supabase.auth.getUser.mockResolvedValue({ data: { user: null } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  supabase.state.listener = undefined;
});

describe("loading", () => {
  it("ends with the current user", async () => {
    supabase.auth.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    const { result } = renderHook(useAuth, { wrapper });
    expect(result.current.isLoadingAuth).toBe(true);
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(result.current.user).toEqual({ id: "user-1" });
  });

  it("ends signed out when getUser fails, without an unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      supabase.auth.getUser.mockRejectedValue(new Error("offline"));
      const { result } = renderHook(useAuth, { wrapper });
      await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
      expect(result.current.user).toBeNull();
      // Unhandled rejections are reported after the microtask queue drains.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("keeps the user from an auth event that arrives before getUser resolves", async () => {
    const pending = deferred<{ data: { user: null } }>();
    supabase.auth.getUser.mockReturnValue(pending.promise);
    const { result } = renderHook(useAuth, { wrapper });
    start();
    signIn("user-1");
    await act(async () => pending.resolve({ data: { user: null } }));
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(result.current.user).toEqual({ id: "user-1" });
  });

  it("keeps a sign-out from another tab that arrives before getUser resolves", async () => {
    const pending = deferred<{ data: { user: { id: string } } }>();
    supabase.auth.getUser.mockReturnValue(pending.promise);
    const { result } = renderHook(useAuth, { wrapper });
    act(() => supabase.state.listener?.("SIGNED_OUT", null));
    await act(async () => pending.resolve({ data: { user: { id: "user-1" } } }));
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it("keeps the event's user when getUser fails after an auth event", async () => {
    const pending = deferred<never>();
    supabase.auth.getUser.mockReturnValue(pending.promise);
    const { result } = renderHook(useAuth, { wrapper });
    start();
    signIn("user-1");
    await act(async () => pending.reject(new Error("offline")));
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(result.current.user).toEqual({ id: "user-1" });
  });

  it.each(["TOKEN_REFRESHED", "USER_UPDATED", "PASSWORD_RECOVERY"])(
    "lets getUser override a %s event that arrives first",
    async (event) => {
      const pending = deferred<{ data: { user: null } }>();
      supabase.auth.getUser.mockReturnValue(pending.promise);
      const { result } = renderHook(useAuth, { wrapper });
      act(() => supabase.state.listener?.(event, { user: { id: "stale" } }));
      await act(async () => pending.resolve({ data: { user: null } }));
      await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
      expect(result.current.user).toBeNull();
    }
  );

  it("lets getUser override the unverified INITIAL_SESSION", async () => {
    const pending = deferred<{ data: { user: null } }>();
    supabase.auth.getUser.mockReturnValue(pending.promise);
    const { result } = renderHook(useAuth, { wrapper });
    act(() => supabase.state.listener?.("INITIAL_SESSION", { user: { id: "stale" } }));
    await act(async () => pending.resolve({ data: { user: null } }));
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it("reports signed out without calling Supabase when it isn't configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(result.current.user).toBeNull();
    await act(() => result.current.signOut());
    expect(supabase.createBrowserClient).not.toHaveBeenCalled();
  });
});

it("follows auth state changes", async () => {
  const { result } = renderHook(useAuth, { wrapper });
  await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
  start();
  signIn();
  expect(result.current.user).toEqual({ id: "user-1" });
  act(() => supabase.state.listener?.("SIGNED_OUT", null));
  expect(result.current.user).toBeNull();
});

describe("auth modal", () => {
  it("runs the after-sign-in callback once, after closing the modal", async () => {
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    start();
    vi.useFakeTimers();
    const onSuccess = vi.fn();
    act(() => result.current.openAuthModal(onSuccess));
    expect(result.current.isAuthModalOpen).toBe(true);

    signIn();
    expect(result.current.isAuthModalOpen).toBe(false);
    expect(onSuccess).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(AUTH_CALLBACK_DELAY_MS));
    expect(onSuccess).toHaveBeenCalledOnce();

    signIn();
    act(() => vi.advanceTimersByTime(AUTH_CALLBACK_DELAY_MS));
    expect(onSuccess).toHaveBeenCalledOnce();
  });

  it("drops the callback when the modal is closed", async () => {
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    start();
    vi.useFakeTimers();
    const onSuccess = vi.fn();
    act(() => result.current.openAuthModal(onSuccess));
    act(() => result.current.closeAuthModal());
    signIn();
    act(() => vi.advanceTimersByTime(AUTH_CALLBACK_DELAY_MS));
    expect(onSuccess).not.toHaveBeenCalled();
  });
});

describe("signOut", () => {
  it("signs out through Supabase", async () => {
    const { result } = renderHook(useAuth, { wrapper });
    await act(() => result.current.signOut());
    expect(supabase.auth.signOut).toHaveBeenCalledOnce();
  });

  it.each([
    [undefined, "global"],
    [{ scope: "local" as const }, "local"],
    // A button's onClick can hand over its event.
    [{ type: "click" } as never, "global"],
  ])("with %j, asks Supabase for the %s scope", async (options, scope) => {
    const { result } = renderHook(useAuth, { wrapper });
    await act(() => result.current.signOut(options));
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope });
  });

  it("rejects with the error Supabase returns", async () => {
    const error = new Error("network down");
    supabase.auth.signOut.mockResolvedValueOnce({ error } as never);
    const { result } = renderHook(useAuth, { wrapper });
    await expect(act(() => result.current.signOut())).rejects.toBe(error);
  });
});

it("ignores a repeated SIGNED_IN for the same session, as when the tab is shown again", async () => {
  const { result } = renderHook(useAuth, { wrapper });
  await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
  start();
  signIn();
  const onSuccess = vi.fn();
  act(() => result.current.openAuthModal(onSuccess));
  signIn();
  act(() => supabase.state.listener?.("TOKEN_REFRESHED", { access_token: "renewed", user: { id: "user-1" } }));
  expect(result.current.isAuthModalOpen).toBe(true);
  signIn("user-2");
  expect(result.current.isAuthModalOpen).toBe(false);
});

it("closes the modal after sign-in when it was opened without a callback", async () => {
  const { result } = renderHook(useAuth, { wrapper });
  await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
  start();
  act(() => result.current.openAuthModal());
  signIn();
  expect(result.current.isAuthModalOpen).toBe(false);
});

it("unsubscribes and cancels a pending callback on unmount", async () => {
  const { result, unmount } = renderHook(useAuth, { wrapper });
  await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
  start();
  vi.useFakeTimers();
  const onSuccess = vi.fn();
  act(() => result.current.openAuthModal(onSuccess));
  signIn();
  unmount();
  vi.advanceTimersByTime(AUTH_CALLBACK_DELAY_MS);
  expect(supabase.auth.unsubscribe).toHaveBeenCalledOnce();
  expect(onSuccess).not.toHaveBeenCalled();
});

it("throws a clear error when useAuth is used outside AuthProvider", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  function Orphan() {
    useAuth();
    return null;
  }
  expect(() => render(<Orphan />)).toThrow("useAuth must be used inside AuthProvider");
});

describe("initialUser", () => {
  const initial = { id: "server-user" } as never;

  it("renders the server's user without loading", () => {
    supabase.auth.getUser.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(useAuth, {
      wrapper: ({ children }) => <AuthProvider initialUser={initial}>{children}</AuthProvider>,
    });
    expect(result.current.user).toEqual({ id: "server-user" });
    expect(result.current.isLoadingAuth).toBe(false);
  });

  it("renders signed out without loading when the server knows there is no user", () => {
    supabase.auth.getUser.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(useAuth, {
      wrapper: ({ children }) => <AuthProvider initialUser={null}>{children}</AuthProvider>,
    });
    expect(result.current.user).toBeNull();
    expect(result.current.isLoadingAuth).toBe(false);
  });

  it("lets getUser replace it, for example after the session expired", async () => {
    supabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    const { result } = renderHook(useAuth, {
      wrapper: ({ children }) => <AuthProvider initialUser={initial}>{children}</AuthProvider>,
    });
    await waitFor(() => expect(result.current.user).toBeNull());
  });

  it("keeps it when getUser resolves with a retryable fetch error, as supabase-js does offline", async () => {
    const error = Object.assign(new Error("offline"), { name: "AuthRetryableFetchError" });
    supabase.auth.getUser.mockResolvedValue({ data: { user: null }, error });
    const { result } = renderHook(useAuth, {
      wrapper: ({ children }) => <AuthProvider initialUser={initial}>{children}</AuthProvider>,
    });
    await waitFor(() => expect(supabase.auth.getUser).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.user).toEqual({ id: "server-user" });
  });

  it("keeps it when getUser rejects", async () => {
    supabase.auth.getUser.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(useAuth, {
      wrapper: ({ children }) => <AuthProvider initialUser={initial}>{children}</AuthProvider>,
    });
    await act(async () => {});
    expect(result.current.user).toEqual({ id: "server-user" });
  });
});

describe("clientOptions", () => {
  it("calls a function form in the browser, once per client", async () => {
    supabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    const options = { cookieOptions: { secure: false } };
    const factory = vi.fn(() => options);
    const { result } = renderHook(useAuth, {
      wrapper: ({ children }) => <AuthProvider clientOptions={factory}>{children}</AuthProvider>,
    });
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    expect(supabase.createBrowserClient.mock.calls[0][1]).toBe(options);
  });

  const clientOptions = { cookieOptions: { secure: false } };

  it("passes them to the browser client, including for sign-out", async () => {
    supabase.auth.getUser.mockResolvedValue({ data: { user: null } });
    const { result } = renderHook(useAuth, {
      wrapper: ({ children }) => <AuthProvider clientOptions={clientOptions}>{children}</AuthProvider>,
    });
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
    await act(() => result.current.signOut());
    expect(supabase.createBrowserClient).toHaveBeenCalledTimes(2);
    for (const call of supabase.createBrowserClient.mock.calls) expect(call[1]).toBe(clientOptions);
  });
});
