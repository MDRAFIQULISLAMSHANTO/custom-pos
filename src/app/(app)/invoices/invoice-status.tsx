import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/app/status-badge";

/** An invoice's state, as the reader meets it: a sent one waits for the shop, and is the shop's to receive. */
export function InvoiceStatus({ status, missing, forShop }: { status: string; missing: number; forShop?: boolean }) {
  const t = useTranslations("invoices");
  if (status === "sent" && forShop) return <StatusBadge status="ready" />;
  if (status === "received_with_shortage" && missing > 0) return <Badge variant="danger">{t("shortBy", { count: missing })}</Badge>;
  return <StatusBadge status={status} />;
}
