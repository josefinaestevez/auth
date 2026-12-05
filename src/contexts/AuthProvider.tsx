"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { createBrowserClient } from "../supabase/client";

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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const pendingCallback = useRef<(() => void) | null>(null);

  useEffect(() => {
    const supabase = createBrowserClient();
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setIsLoadingAuth(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        if (session?.user && pendingCallback.current) {
          const cb = pendingCallback.current;
          pendingCallback.current = null;
          setIsAuthModalOpen(false);
          // Defer so modal close animation runs first
          setTimeout(cb, 150);
        }
      }
    );

    return () => subscription.unsubscribe();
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
    await createBrowserClient().auth.signOut();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoadingAuth,
        openAuthModal,
        closeAuthModal,
        isAuthModalOpen,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
