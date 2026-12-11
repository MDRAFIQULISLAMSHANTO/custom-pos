"use client";

import { createContext, use, type ReactNode } from "react";
import type { AppContext } from "@/lib/types";

const Ctx = createContext<AppContext | null>(null);

export function AppProvider({ value, children }: { value: AppContext; children: ReactNode }) {
  return <Ctx value={value}>{children}</Ctx>;
}

export function useApp(): AppContext {
  const value = use(Ctx);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}

export function useIsAdmin() {
  const { role } = useApp();
  return role === "depot_admin" || role === "shop_admin";
}
