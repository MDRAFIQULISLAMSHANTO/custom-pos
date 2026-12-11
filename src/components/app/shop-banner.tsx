"use client";

import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { useApp } from "./context";

/** Grace-period and expiring-soon notices for own-business shops (AC3). */
export function ShopBanner() {
  const ctx = useApp();
  const t = useTranslations("auth");
  if (ctx.shop.type !== "own_business" || !ctx.shop.expiresAt || ctx.expiresInDays === null) return null;
  const date = formatDate(ctx.shop.expiresAt);
  let text: string | null = null;
  if (ctx.shop.status === "grace") text = t("graceBanner", { date, days: ctx.graceDaysLeft });
  else if (ctx.expiresInDays <= 7) text = t("expiringBanner", { date });
  if (!text) return null;
  return (
    <div role="status" className="flex items-start gap-2 border-b border-warning/30 bg-warning-soft px-4 py-2 text-sm text-warning-text md:px-6 print:hidden">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {text}
    </div>
  );
}
