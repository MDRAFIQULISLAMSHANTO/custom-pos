"use client";

import { useTranslations } from "next-intl";
import { CircleCheck, Printer } from "lucide-react";
import { formatBDT } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function SaleDone({ done, onNew }: { done: { id: string; billNo: number; change: number; total: number } | null; onNew: () => void }) {
  const t = useTranslations("sell");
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
