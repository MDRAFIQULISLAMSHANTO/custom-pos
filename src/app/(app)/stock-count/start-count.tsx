"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ScanBarcode } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SaveButton } from "@/components/app/save-button";

/** Starts a count: a shop's own at once, the depot after choosing which place. */
export function StartCountButton({ shopId, shops }: { shopId: string; shops?: { id: string; name: string }[] }) {
  const t = useTranslations("stockCount");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [shop, setShop] = useState(shopId);
  const [busy, setBusy] = useState(false);
  const start = async (id: string) => {
    setBusy(true);
    const { data } = await run<string>("start_stock_count", { p_shop_id: id, p_note: null }, { success: t("started"), refresh: false });
    setBusy(false);
    if (data) router.push(`/stock-count/${data}`);
  };
  if (!shops) return <Button disabled={busy} onClick={() => void start(shopId)}><ScanBarcode /> {t("start")}</Button>;
  return (
    <>
      <Button onClick={() => { setShop(shopId); setOpen(true); }}><ScanBarcode /> {t("start")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("start")}</DialogTitle>
            <DialogDescription>{t("startBody")}</DialogDescription>
          </DialogHeader>
          <Field missing={tc("chooseOne")}>
            <FieldLabel htmlFor="count-shop">{t("countWhere")}</FieldLabel>
            <NativeSelect id="count-shop" required value={shop} onChange={(e) => setShop(e.target.value)}>
              {shops.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.name}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton ready={Boolean(shop)} disabled={busy} onClick={() => void start(shop)}>{t("startNow")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
