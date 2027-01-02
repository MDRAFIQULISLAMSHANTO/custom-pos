"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ban, FileText, Printer } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { docNo } from "@/lib/doc-no";
import { formatBDT } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ChoiceChip, ChoiceChips } from "@/components/app/tabs";
import { SaveButton } from "@/components/app/save-button";

const REASONS = ["wrongShop", "wrongGoods", "shopAsked"] as const;

/** B2: takes back a delivery the shop has not confirmed. The invoice stays on record as cancelled. */
export function CancelInvoiceButton({ id, no, shop, units }: { id: string; no: number; shop: string; units: number }) {
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [goods, setGoods] = useState<"depot" | "on_way">("depot");
  const [reason, setReason] = useState<(typeof REASONS)[number] | "">("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant="ghost" className="text-danger-text hover:text-danger-text" onClick={() => setOpen(true)}><Ban /> {t("cancel")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("cancelTitle", { no: docNo("invoice", no) })}</DialogTitle>
            <DialogDescription>{t("cancelBody", { count: units, shop })}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span className="font-display text-sm font-medium">{t("goodsAt")}</span>
              <ChoiceChips type="single" value={goods} onValueChange={(v) => v && setGoods(v as typeof goods)} aria-label={t("goodsAt")}>
                <ChoiceChip value="depot">{t("atDepot")}</ChoiceChip>
                <ChoiceChip value="on_way">{t("onWay")}</ChoiceChip>
              </ChoiceChips>
            </div>
            <Field missing={t("chooseReason")}>
              <FieldLabel htmlFor="cancel-reason">{t("reason")}</FieldLabel>
              <NativeSelect id="cancel-reason" required value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
                <NativeSelectOption value="">{t("pickReason")}</NativeSelectOption>
                {REASONS.map((r) => <NativeSelectOption key={r} value={r}>{t(`reasons.${r}`)}</NativeSelectOption>)}
              </NativeSelect>
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t("keep")}</Button>
            <SaveButton variant="destructive" ready={Boolean(reason)} disabled={busy} onClick={async () => {
              setBusy(true);
              const { error } = await run("cancel_depot_invoice", { p_invoice_id: id, p_goods_at: goods, p_reason: reason }, { success: t("cancelled", { no: docNo("invoice", no) }) });
              setBusy(false);
              if (!error) setOpen(false);
            }}>{busy ? tc("saving") : t("cancel")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** C4: the delivery note that travels with the goods. Prices stay off it unless ticked. */
export function ChallanButton({ id, no, shop, date, items }: {
  id: string;
  no: number;
  shop: string;
  date: string;
  items: { id: string; name: string; qty: number; unitPaisa: number; totalPaisa: number }[];
}) {
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [prices, setPrices] = useState(false);
  const cell = "py-2.5 pr-3 last:pr-0 align-top";
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><FileText /> {t("challan")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("challanTitle", { no: docNo("invoice", no) })}</DialogTitle>
            <DialogDescription>{t("toShopOn", { shop, date })}</DialogDescription>
          </DialogHeader>
          <label className="flex min-h-11 w-fit items-center gap-3 text-sm">
            <Checkbox checked={prices} onCheckedChange={(v) => setPrices(v === true)} /> {t("showPrices")}
          </label>
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className={`${cell} font-medium`}>{tc("product")}</th>
                <th className={`${cell} text-right font-medium`}>{tc("quantity")}</th>
                {prices && <th className={`${cell} text-right font-medium`}>{tc("price")}</th>}
                {prices && <th className={`${cell} text-right font-medium`}>{tc("total")}</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((i) => (
                <tr key={i.id}>
                  <td className={cell}>{i.name}</td>
                  <td className={`${cell} money text-right font-medium`}>{i.qty}</td>
                  {prices && <td className={`${cell} money text-right`}>{formatBDT(i.unitPaisa)}</td>}
                  {prices && <td className={`${cell} money text-right font-medium`}>{formatBDT(i.totalPaisa)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("close")}</Button>
            <Button asChild><a href={`/print/challan/${id}${prices ? "?prices=1" : ""}`} target="_blank" rel="noreferrer"><Printer /> {t("printChallan")}</a></Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
