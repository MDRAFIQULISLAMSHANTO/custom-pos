"use client";

import { useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { supabaseBrowser } from "@/lib/supabase/client";
import { parseError, type AppError } from "@/lib/errors";
import { formatBDT } from "@/lib/money";

/** Money-valued error params arrive as paisa; show them as ৳. */
const MONEY_PARAMS = new Set(["due", "value", "max", "min"]);
/** `available` is a count for stock, but money for these codes. */
const MONEY_AVAILABLE = new Set(["DUE_LIMIT_EXCEEDED", "INSUFFICIENT_CREDIT"]);

export function useErrorMessage() {
  const t = useTranslations("errors");
  return useCallback(
    (error: AppError) => {
      const params: Record<string, string> = {};
      for (const [k, v] of Object.entries(error.params)) {
        params[k] = MONEY_PARAMS.has(k) || (MONEY_AVAILABLE.has(error.code) && k === "available")
          ? formatBDT(Number(v))
          : v;
      }
      return t(error.code, params as never);
    },
    [t],
  );
}

type RunOptions = { success?: string; refresh?: boolean; silent?: boolean };

/** Calls an RPC as the signed-in user, toasts errors by code, refreshes server data on success. */
export function useRpc() {
  const router = useRouter();
  const message = useErrorMessage();
  const [pending, start] = useTransition();

  const run = useCallback(
    async <T,>(fn: string, args: Record<string, unknown>, options: RunOptions = {}) => {
      const { data, error } = await supabaseBrowser().rpc(fn, args);
      if (error) {
        const parsed = parseError(error);
        if (!options.silent) toast.error(message(parsed));
        return { error: parsed } as { data?: undefined; error: AppError };
      }
      if (options.success) toast.success(options.success);
      if (options.refresh !== false) start(() => router.refresh());
      return { data: data as T } as { data: T; error?: undefined };
    },
    [message, router],
  );

  return { run, refreshing: pending };
}
