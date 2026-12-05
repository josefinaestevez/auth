// @vitest-environment jsdom
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

type AuthListener = (event: string, session: { user: { id: string } } | null) => void;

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
  return { auth, state, createBrowserClient: vi.fn(() => ({ auth })) };
});
vi.mock("../src/supabase/client", () => ({ createBrowserClient: supabase.createBrowserClient }));

import { AUTH_CALLBACK_DELAY_MS, AuthProvider, useAuth } from "../src/contexts/AuthProvider";

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;
const signIn = (id = "user-1") => act(() => supabase.state.listener?.("SIGNED_IN", { user: { id } }));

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

  it("ends signed out when getUser fails", async () => {
    supabase.auth.getUser.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(useAuth, { wrapper });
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
  signIn();
  expect(result.current.user).toEqual({ id: "user-1" });
  act(() => supabase.state.listener?.("SIGNED_OUT", null));
  expect(result.current.user).toBeNull();
});

describe("auth modal", () => {
  it("runs the after-sign-in callback once, after closing the modal", async () => {
    const { result } = renderHook(useAuth, { wrapper });
    await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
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
    vi.useFakeTimers();
    const onSuccess = vi.fn();
    act(() => result.current.openAuthModal(onSuccess));
    act(() => result.current.closeAuthModal());
    signIn();
    act(() => vi.advanceTimersByTime(AUTH_CALLBACK_DELAY_MS));
    expect(onSuccess).not.toHaveBeenCalled();
  });
});

it("signs out through Supabase", async () => {
  const { result } = renderHook(useAuth, { wrapper });
  await act(() => result.current.signOut());
  expect(supabase.auth.signOut).toHaveBeenCalledOnce();
});

it("unsubscribes and cancels a pending callback on unmount", async () => {
  const { result, unmount } = renderHook(useAuth, { wrapper });
  await waitFor(() => expect(result.current.isLoadingAuth).toBe(false));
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
