"use client";

import { useTranslations } from "next-intl";
import { TriangleAlert } from "@/components/icons";
import { useDates } from "@/hooks/use-dates";
import { useApp } from "./context";

/** Grace-period and expiring-soon notices for own-business shops (AC3). */
export function ShopBanner() {
  const ctx = useApp();
  const t = useTranslations("auth");
  const { formatDate } = useDates();
  if (ctx.shop.type !== "own_business" || !ctx.shop.expiresAt || ctx.expiresInDays === null) return null;
  const date = formatDate(ctx.shop.expiresAt);
  let text: string | null = null;
  if (ctx.shop.status === "grace") text = t("graceBanner", { date, days: ctx.graceDaysLeft });
  else if (ctx.expiresInDays <= 7) text = t("expiringBanner", { date });
  if (!text) return null;
  return (
    <div role="status" className="mx-4 mt-4 flex items-start gap-3 rounded-lg border border-warning-line bg-warning-soft px-4 py-3 text-sm text-warning-text md:mx-8 md:mt-6 print:hidden">
      <TriangleAlert className="size-5 shrink-0" aria-hidden />
      {text}
    </div>
  );
}
