"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";

type Variant = "info" | "success" | "warning" | "danger" | "muted";

const VARIANTS: Record<string, Variant> = {
  sent: "info",
  received: "success",
  received_with_shortage: "warning",
  pending: "warning",
  inspected: "success",
  approved: "success",
  rejected: "danger",
  open: "info",
  submitted: "warning",
  active: "success",
  grace: "warning",
  paused: "warning",
  locked: "danger",
  inactive: "danger",
  low: "warning",
  out: "danger",
  restock: "success",
  write_off: "danger",
  resend: "info",
  checking: "warning",
  voided: "muted",
  closed: "muted",
  voucher_issued: "info",
  voucher_redeemed: "success",
  voucher_void: "muted",
  voucher_expired: "danger",
  promo_running: "success",
  promo_scheduled: "info",
  promo_paused: "warning",
  promo_ended: "muted",
  promo_used_up: "muted",
};

/** Status pill (DESIGN.md §7). */
export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("status");
  const key = status as Parameters<typeof t>[0];
  return <Badge variant={VARIANTS[status] ?? "muted"}>{t.has(key) ? t(key) : status}</Badge>;
}
