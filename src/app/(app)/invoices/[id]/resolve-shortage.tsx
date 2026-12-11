"use client";

import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";

export function ResolveShortage({ shortageId }: { shortageId: string }) {
  const t = useTranslations("invoices");
  const { run, refreshing } = useRpc();
  const resolve = (resolution: "restock" | "write_off") =>
    run("resolve_shortage", { p_shortage_id: shortageId, p_resolution: resolution, p_note: null }, { success: t("resolved") });
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" disabled={refreshing} onClick={() => resolve("restock")}>{t("resolveRestock")}</Button>
      <Button size="sm" variant="ghost" disabled={refreshing} onClick={() => resolve("write_off")}>{t("resolveWriteOff")}</Button>
    </div>
  );
}
