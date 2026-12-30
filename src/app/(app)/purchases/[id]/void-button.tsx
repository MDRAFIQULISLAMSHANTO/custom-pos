"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ban } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function VoidPurchaseButton({ id }: { id: string }) {
  const t = useTranslations("purchases");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [reason, setReason] = useState("");
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive"><Ban /> {t("void")}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("voidTitle")}</AlertDialogTitle>
          <AlertDialogDescription>{t("voidBody")}</AlertDialogDescription>
        </AlertDialogHeader>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("voidReason")} aria-label={t("voidReason")} />
        <AlertDialogFooter>
          <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
          <AlertDialogAction disabled={!reason.trim()} onClick={() => run("void_purchase", { p_purchase_id: id, p_reason: reason })}>
            {t("void")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
