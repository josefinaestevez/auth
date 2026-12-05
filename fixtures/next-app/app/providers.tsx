"use client";

import type { ReactNode } from "react";
import { AuthProvider } from "@josefinaestevez/auth/react";

export function Providers({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
