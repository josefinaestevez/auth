"use client";

import { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseConfig, type SupabaseConfig } from "../config";
import { createBrowserClient, type BrowserClientOptions } from "../supabase/client";

/** Delay before the after-sign-in callback, so the modal's close animation runs first. */
export const AUTH_CALLBACK_DELAY_MS = 150;

export interface AuthContextValue {
  user: User | null;
  isLoadingAuth: boolean;
  /** Open the auth modal. Optional callback fires after successful sign-in. */
  openAuthModal: (onSuccess?: () => void) => void;
  closeAuthModal: () => void;
  isAuthModalOpen: boolean;
  /** Sign out. Rejects with Supabase's error when the sign-out fails. */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: ReactNode;
  /**
   * The user the server already knows (`null` for signed out), so the first render shows it instead of a
   * loading state. The browser still checks it with `getUser()`; if that check can't reach Supabase, the
   * initial user stays. Leave it out to start loading. Read when the provider mounts: to give it a different
   * user later, remount it with a `key`.
   */
  initialUser?: User | null;
  /**
   * Options for the browser client. Pass a function when they need browser globals, because the provider
   * is also rendered on the server: `() => ({ auth: { detectSessionInUrl: false } })`. Cookies are `Secure`
   * by default (see `createBrowserClient`).
   * Read when the provider mounts; later changes are ignored.
   */
  clientOptions?: BrowserClientOptions | (() => BrowserClientOptions);
}

/**
 * Tracks the signed-in user. Without Supabase settings it reports a signed-out user
 * instead of throwing, so apps where accounts are optional still render.
 */
export function AuthProvider({ children, initialUser, clientOptions }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(initialUser ?? null);
  // Without settings there's nothing to load, and a known initial user needs no loading state.
  // NEXT_PUBLIC_* values match on server and client.
  const [isLoadingAuth, setIsLoadingAuth] = useState(() => initialUser === undefined && getSupabaseConfig() !== null);
  const clientOptionsRef = useRef(clientOptions);
  const browserClient = (config: SupabaseConfig) => {
    const options = clientOptionsRef.current;
    return createBrowserClient(config, typeof options === "function" ? options() : options);
  };
  const hadInitialUser = useRef(initialUser !== undefined);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const pendingCallback = useRef<(() => void) | null>(null);

  useEffect(() => {
    const config = getSupabaseConfig();
    if (!config) return;

    let active = true;
    // Set by SIGNED_IN or SIGNED_OUT. Such an event is newer than the getUser() call below, so a late
    // getUser() result must not overwrite it (e.g. SIGNED_OUT from another tab).
    let newerEventSeen = false;
    let callbackTimer: ReturnType<typeof setTimeout> | undefined;
    const supabase = browserClient(config);

    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!active || newerEventSeen) return;
        // supabase-js reports an unreachable Supabase as a resolved error, not a rejection.
        if (error?.name === "AuthRetryableFetchError" && hadInitialUser.current) return;
        setUser(data.user ?? null);
      })
      // Offline or an expired session: treat as signed out rather than loading forever, unless the server
      // already told us who the user is and we just couldn't verify it.
      .catch(() => {
        if (active && !newerEventSeen && !hadInitialUser.current) setUser(null);
      })
      .finally(() => {
        if (active) setIsLoadingAuth(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      // Other events (INITIAL_SESSION, TOKEN_REFRESHED, USER_UPDATED...) don't mean the user changed, and
      // INITIAL_SESSION comes from unverified local storage, so getUser() stays authoritative over them.
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") newerEventSeen = true;
      setUser(session?.user ?? null);
      if (session?.user && pendingCallback.current) {
        const callback = pendingCallback.current;
        pendingCallback.current = null;
        setIsAuthModalOpen(false);
        callbackTimer = setTimeout(callback, AUTH_CALLBACK_DELAY_MS);
      }
    });

    return () => {
      active = false;
      clearTimeout(callbackTimer);
      subscription.unsubscribe();
    };
  }, []);

  const openAuthModal = useCallback((onSuccess?: () => void) => {
    pendingCallback.current = onSuccess ?? null;
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    pendingCallback.current = null;
    setIsAuthModalOpen(false);
  }, []);

  const signOut = useCallback(async () => {
    const config = getSupabaseConfig();
    // Without settings nobody can be signed in, so there's nothing to sign out of.
    if (!config) return;
    // Supabase returns the error instead of throwing; surface it so a failed sign-out isn't reported as done.
    const { error } = await browserClient(config).auth.signOut();
    if (error) throw error;
  }, []);

  const value = useMemo(
    () => ({ user, isLoadingAuth, openAuthModal, closeAuthModal, isAuthModalOpen, signOut }),
    [user, isLoadingAuth, openAuthModal, closeAuthModal, isAuthModalOpen, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
