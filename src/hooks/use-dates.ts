"use client";

import { useMemo } from "react";
import { useLocale } from "next-intl";
import { datesFor } from "@/lib/dates";

/** Dates in the reader's language, for client components. Server components use `getDates()`. */
export function useDates() {
  const locale = useLocale();
  return useMemo(() => datesFor(locale), [locale]);
}
