"use client";

import { useTranslations } from "next-intl";
import { CircleCheck, Printer } from "lucide-react";
import { formatBDT } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useBalanceText } from "@/components/app/account-payment";
import type { Done } from "./register";

export function SaleDone({ done, onNew }: { done: Done | null; onNew: () => void }) {
  const t = useTranslations("sell");
  const balanceText = useBalanceText();
  return (
    <Dialog open={Boolean(done)} onOpenChange={(o) => { if (!o) onNew(); }}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        {done && (
          <div className="flex flex-col items-center gap-4 text-center">
            <CircleCheck className="size-12 text-success" aria-hidden />
            <DialogHeader>
              <DialogTitle className="text-center text-base">{t("doneTitle", { no: done.billNo })}</DialogTitle>
            </DialogHeader>
            <p className="pos-total money">{formatBDT(done.total)}</p>
            {done.change > 0 && (
              <p className="w-full rounded-xl bg-success-soft px-4 py-3 text-[15px] font-semibold text-success-text">
                {t("doneChange", { amount: formatBDT(done.change) })}
              </p>
            )}
            {done.account && (
              <div className="w-full rounded-xl border bg-surface px-4 py-3 text-sm">
                {done.account.paid > 0 && <p className="font-semibold">{t("doneAccount", { amount: formatBDT(done.account.paid) })}</p>}
                <p className="text-muted-foreground">{t("doneBalance", { name: done.account.name, balance: balanceText(done.account.balance) })}</p>
              </div>
            )}
            <div className="flex w-full flex-col gap-2">
              <Button size="lg" variant="outline" onClick={() => window.open(`/print/receipt/${done.id}`, "_blank", "noopener")}>
                <Printer /> {t("printReceipt")}
              </Button>
              <Button size="xl" onClick={onNew} autoFocus>{t("newSale")}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
