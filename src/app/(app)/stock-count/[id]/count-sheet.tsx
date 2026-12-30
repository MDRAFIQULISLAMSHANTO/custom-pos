"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ScanBarcode } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Section } from "@/components/app/card-section";
import { ProductPicker } from "@/components/app/product-picker";
import { QtyStepper } from "@/components/app/qty-stepper";

type P = { id: string; name: string; barcode: string | null };

export function CountSheet({ countId, canEdit, products, initial, depotId, shopId }: {
  countId: string; canEdit: boolean; products: P[]; initial: Record<string, number>; depotId: string; shopId: string;
}) {
  const t = useTranslations("stockCount");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [counts, setCounts] = useState<Record<string, number>>(initial);
  const [code, setCode] = useState("");
  const scanRef = useRef<HTMLInputElement>(null);
  const byId = new Map(products.map((p) => [p.id, p]));

  const setQty = async (productId: string, qty: number, add = false) => {
    const { data } = await run<number>("set_count_item", { p_count_id: countId, p_product_id: productId, p_qty: qty, p_add: add }, { refresh: false });
    if (typeof data === "number") setCounts((c) => ({ ...c, [productId]: data }));
  };

  const scan = async () => {
    const value = code.trim();
    setCode("");
    if (!value) return;
    const p = products.find((x) => x.barcode === value);
    if (!p) {
      toast.error(t("scanUnknown", { code: value }));
      return;
    }
    await setQty(p.id, 1, true);
    scanRef.current?.focus();
  };

  const counted = Object.entries(counts).filter(([id]) => byId.has(id));

  return (
    <div className="flex flex-col gap-4">
      {canEdit && (
        <Section>
          <form className="flex flex-col gap-3 md:flex-row" onSubmit={(e) => { e.preventDefault(); void scan(); }}>
            <InputGroup className="h-12 flex-1">
              <InputGroupAddon><ScanBarcode /></InputGroupAddon>
              <InputGroupInput ref={scanRef} autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("scanPlaceholder")} className="font-mono text-base" aria-label={t("scanPlaceholder")} />
            </InputGroup>
            <ProductPicker owners={[depotId, shopId]} stockShopId={shopId} onPick={(p) => setQty(p.id, (counts[p.id] ?? 0) + 1)} label={tc("add")} />
          </form>
        </Section>
      )}
      <Section title={`${t("counted")} (${counted.length})`} bodyClassName="p-0">
        {counted.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{t("noItems")}</p> : (
          <ul className="divide-y">
            {counted.map(([id, qty]) => (
              <li key={id} className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-6">
                <div className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium wrap-break-word">{byId.get(id)?.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{byId.get(id)?.barcode ?? "—"}</span>
                </div>
                {canEdit ? <QtyStepper value={qty} min={0} onChange={(v) => setQty(id, v)} /> : <span className="money">{qty}</span>}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {canEdit && (
        <div className="flex justify-end">
          <AlertDialog>
            <AlertDialogTrigger asChild><Button size="lg">{t("submit")}</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("submitTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("submitBody")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
                <AlertDialogAction onClick={async () => {
                  const { error } = await run("submit_stock_count", { p_count_id: countId }, { success: t("submitted"), refresh: false });
                  if (!error) router.refresh();
                }}>{t("submit")}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )}
    </div>
  );
}

export function DecideCount({ countId }: { countId: string }) {
  const t = useTranslations("stockCount");
  const { run, refreshing } = useRpc();
  return (
    <div className="flex gap-2">
      <Button variant="ghost" disabled={refreshing} onClick={() => run("decide_stock_count", { p_count_id: countId, p_approve: false, p_note: null }, { success: t("rejected") })}>{t("reject")}</Button>
      <Button disabled={refreshing} onClick={() => run("decide_stock_count", { p_count_id: countId, p_approve: true, p_note: null }, { success: t("approved") })}>{t("approve")}</Button>
    </div>
  );
}
