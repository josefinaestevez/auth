"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { getSupabaseConfig } from "../config";
import { createBrowserClient } from "../supabase/client";

/** Delay before the after-sign-in callback, so the modal's close animation runs first. */
export const AUTH_CALLBACK_DELAY_MS = 150;

interface AuthContextValue {
  user: User | null;
  isLoadingAuth: boolean;
  /** Open the auth modal. Optional callback fires after successful sign-in. */
  openAuthModal: (onSuccess?: () => void) => void;
  closeAuthModal: () => void;
  isAuthModalOpen: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Tracks the signed-in user. Without Supabase settings it reports a signed-out user
 * instead of throwing, so apps where accounts are optional still render.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Without settings there's nothing to load. NEXT_PUBLIC_* values match on server and client.
  const [isLoadingAuth, setIsLoadingAuth] = useState(() => getSupabaseConfig() !== null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const pendingCallback = useRef<(() => void) | null>(null);

  useEffect(() => {
    const config = getSupabaseConfig();
    if (!config) return;

    let active = true;
    let callbackTimer: ReturnType<typeof setTimeout> | undefined;
    const supabase = createBrowserClient(config);

    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active) setUser(data.user ?? null);
      })
      // Offline or an expired session: treat as signed out rather than loading forever.
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setIsLoadingAuth(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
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
    if (config) await createBrowserClient(config).auth.signOut();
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
