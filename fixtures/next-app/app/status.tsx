"use client";

import { getSupabaseConfig } from "@josefinaestevez/auth";
import { useAuth } from "@josefinaestevez/auth/react";
import { createBrowserClient } from "@josefinaestevez/auth/supabase/client";

export function Status() {
  const { user, isLoadingAuth } = useAuth();
  // Rendered into the browser bundle, so the build check can find the inlined URL.
  const config = getSupabaseConfig();
  const client = config ? createBrowserClient(config) : null;
  return (
    <p data-supabase-url={config?.url}>
      {isLoadingAuth ? "Loading" : user ? "Signed in" : "Signed out"} · client {client ? "ready" : "off"}
    </p>
  );
}
