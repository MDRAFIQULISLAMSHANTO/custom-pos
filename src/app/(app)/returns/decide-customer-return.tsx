"use client";

import { useTranslations } from "next-intl";
import { Check, X } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";

export function DecideCustomerReturn({ returnId }: { returnId: string }) {
  const t = useTranslations("returns.customer");
  const { run, refreshing } = useRpc();
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="ghost" disabled={refreshing}
        onClick={() => run("decide_customer_return", { p_return_id: returnId, p_approve: false, p_note: null }, { success: t("rejected") })}>
        <X /> {t("reject")}
      </Button>
      <Button size="sm" disabled={refreshing}
        onClick={() => run("decide_customer_return", { p_return_id: returnId, p_approve: true, p_note: null }, { success: t("approved") })}>
        <Check /> {t("approve")}
      </Button>
    </div>
  );
}
