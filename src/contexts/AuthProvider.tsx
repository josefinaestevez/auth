"use client";

import { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef, type ReactNode } from "react";
import type { AuthError, User } from "@supabase/supabase-js";
import { getSupabaseConfig, type SupabaseConfig } from "../config";
import { createBrowserClient, type BrowserClientOptions } from "../supabase/client";

/** Delay before the after-sign-in callback, so the modal's close animation runs first. */
export const AUTH_CALLBACK_DELAY_MS = 150;

export interface AuthContextValue {
  user: User | null;
  isLoadingAuth: boolean;
  /** Open the auth modal. It closes after a successful sign-in, and then the optional callback runs. */
  openAuthModal: (onSuccess?: () => void) => void;
  closeAuthModal: () => void;
  isAuthModalOpen: boolean;
  /** Sign out. Rejects with Supabase's error when the sign-out fails. */
  signOut: () => Promise<void>;
}

/** Statuses Supabase gives a session that is missing, expired, revoked or malformed. */
const NO_SESSION_STATUSES = [400, 401, 403, 404];

/** Whether a failed getUser() means signed out, and not that Supabase couldn't answer (offline, 5xx, rate limit). */
function meansSignedOut(error: AuthError): boolean {
  return error.name === "AuthSessionMissingError" || NO_SESSION_STATUSES.includes(error.status ?? 0);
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
  const hasInitialUser = useRef(initialUser !== undefined);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const pendingCallback = useRef<(() => void) | null>(null);

  useEffect(() => {
    const config = getSupabaseConfig();
    if (!config) return;

    let active = true;
    // Set by a sign-in or sign-out that happened after the getUser() call below, whose late result must not
    // overwrite it (e.g. SIGNED_OUT from another tab).
    let newerEventSeen = false;
    // Whether a server has said who the user is, which outranks the stored session.
    let userConfirmed = hasInitialUser.current;
    // The session the client reported last; undefined until INITIAL_SESSION, which ends its start-up.
    let knownToken: string | null | undefined;
    let callbackTimer: ReturnType<typeof setTimeout> | undefined;
    const supabase = browserClient(config);

    /** Closes the modal and runs its callback. Only for a user who just signed in or whom getUser() confirmed. */
    function finishSignIn() {
      const callback = pendingCallback.current;
      pendingCallback.current = null;
      setIsAuthModalOpen(false);
      if (callback) callbackTimer = setTimeout(callback, AUTH_CALLBACK_DELAY_MS);
    }

    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!active || newerEventSeen) return;
        // Supabase couldn't answer: keep the initial user or the stored session's, which it neither confirmed
        // nor denied.
        if (error && !meansSignedOut(error)) return;
        userConfirmed = true;
        setUser(data.user ?? null);
        if (data.user) finishSignIn();
      })
      // An unexpected failure says nothing about the user either.
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingAuth(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const token = session?.access_token ?? null;
      // The client also announces the stored, unverified session as SIGNED_IN: while it starts (before
      // INITIAL_SESSION) and each time the tab is shown again (the same token). Those aren't sign-ins, so
      // getUser() stays authoritative over them, as over INITIAL_SESSION, TOKEN_REFRESHED and the rest.
      const signedIn = event === "SIGNED_IN" && knownToken !== undefined && token !== knownToken;
      if (event === "INITIAL_SESSION" || knownToken !== undefined) knownToken = token;
      if (signedIn || event === "SIGNED_OUT") newerEventSeen = true;
      const storedSession = event === "INITIAL_SESSION" || (event === "SIGNED_IN" && !signedIn);
      if (storedSession && userConfirmed) return;
      setUser(session?.user ?? null);
      if (signedIn) finishSignIn();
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
