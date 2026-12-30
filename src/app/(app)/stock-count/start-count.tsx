"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ClipboardCheck } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";

export function StartCountButton({ shopId }: { shopId: string }) {
  const t = useTranslations("stockCount");
  const router = useRouter();
  const { run, refreshing } = useRpc();
  return (
    <Button disabled={refreshing} onClick={async () => {
      const { data } = await run<string>("start_stock_count", { p_shop_id: shopId, p_note: null }, { success: t("started"), refresh: false });
      if (data) router.push(`/stock-count/${data}`);
    }}>
      <ClipboardCheck /> {t("start")}
    </Button>
  );
}
