"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRpc } from "@/hooks/use-rpc";
import { Input } from "@/components/ui/input";
import { SaveButton } from "@/components/app/save-button";
import { ItemsEditor, linesValid, type EditorLine } from "@/components/app/items-editor";

export function MarkDamagedForm({ shopId, owners }: { shopId: string; owners: string[] }) {
  const t = useTranslations("damaged");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [lines, setLines] = useState<EditorLine[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = linesValid(lines, { limitToStock: true });
  return (
    <div className="flex flex-col gap-3">
      <ItemsEditor key={shopId} lines={lines} onChange={setLines} owners={owners} stockShopId={shopId} limitToStock addLabel={tc("product")} />
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={tc("notePlaceholder")} aria-label={tc("note")} />
      <div className="flex justify-end">
        <SaveButton ready={valid} reason={lines.length ? t("checkUnits") : t("addFirst")} disabled={busy} onClick={async () => {
          setBusy(true);
          let failed = false;
          for (const l of lines) {
            const { error } = await run("mark_damaged", { p_shop_id: shopId, p_product_id: l.product.id, p_qty: l.qty, p_note: note || null }, { refresh: false });
            if (error) { failed = true; break; }
          }
          setBusy(false);
          if (!failed) {
            toast.success(t("marked"));
            setLines([]);
            setNote("");
          }
          router.refresh();
        }}>{busy ? tc("saving") : t("mark")}</SaveButton>
      </div>
    </div>
  );
}

export function CompanyReturnForm({ depotId }: { depotId: string }) {
  const t = useTranslations("damaged");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [lines, setLines] = useState<EditorLine[]>([]);
  const [supplier, setSupplier] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = linesValid(lines, { limitToStock: true });
  return (
    <div className="flex flex-col gap-3">
      <Input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder={t("supplier")} aria-label={t("supplier")} className="max-w-sm" />
      <ItemsEditor lines={lines} onChange={setLines} owners={[depotId]} stockShopId={depotId} bucket="damaged" limitToStock addLabel={tc("product")} />
      <div className="flex justify-end">
        <SaveButton ready={valid} reason={lines.length ? t("checkUnits") : t("addFirst")} disabled={busy} onClick={async () => {
          setBusy(true);
          const { data } = await run<{ return_no: number }>("create_company_return", {
            p_supplier_name: supplier,
            p_items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty })),
            p_note: null,
          }, { success: undefined });
          setBusy(false);
          if (data) {
            toast.success(t("sentToCompany", { no: data.return_no }));
            setLines([]);
          }
        }}>{busy ? tc("saving") : t("send")}</SaveButton>
      </div>
    </div>
  );
}
