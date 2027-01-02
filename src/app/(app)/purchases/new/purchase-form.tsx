"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useRpc, useErrorMessage } from "@/hooks/use-rpc";
import { useDates } from "@/hooks/use-dates";
import { addDaysToDate, todayDhaka } from "@/lib/dates";
import { docNo } from "@/lib/doc-no";
import { formatBDT, tryTaka } from "@/lib/money";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { ShopPaymentMethod } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Section } from "@/components/app/card-section";
import { DateInput } from "@/components/app/date-input";
import { ItemsEditor, lineCostPaisa, linesSum, linesValid, type EditorLine } from "@/components/app/items-editor";
import { MoneyInput } from "@/components/app/money-input";
import { Notice } from "@/components/app/notice";
import { SaveButton } from "@/components/app/save-button";
import { Sums } from "@/components/app/sums";

const METHODS: ShopPaymentMethod[] = ["cash", "bkash", "nagad", "rocket", "bank"];

type Existing = { id: string; purchase_no: number; supplier_invoice_no: string; supplier_name: string; date: string };

/** One save adds the stock, the supplier's bill and what was paid on it. */
export function PurchaseForm({ shopId, suppliers, defaultTerms }: {
  shopId: string;
  suppliers: { name: string; terms: number | null }[];
  /** Days to pay when the supplier has none of its own. */
  defaultTerms: number;
}) {
  const t = useTranslations("purchases");
  const tc = useTranslations("common");
  const router = useRouter();
  const message = useErrorMessage();
  const { formatDate } = useDates();
  const { run } = useRpc();
  const today = todayDhaka();
  const [supplier, setSupplier] = useState("");
  const [billNo, setBillNo] = useState("");
  const [received, setReceived] = useState(today);
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<ShopPaymentMethod | "">("");
  const [payBy, setPayBy] = useState<string | null>(null); // null: follows the supplier's terms
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<EditorLine[]>([]);
  const [existing, setExisting] = useState<Existing | null>(null);
  const [busy, setBusy] = useState(false);

  const { units, total } = linesSum(lines, "cost");
  const paidPaisa = tryTaka(paid);
  const owed = Math.max(0, total - (paidPaisa ?? 0));
  const tooMuch = paidPaisa !== null && lines.length > 0 && paidPaisa > total;
  const terms = suppliers.find((s) => s.name.trim().toLowerCase() === supplier.trim().toLowerCase())?.terms ?? defaultTerms;
  const due = payBy ?? (received ? addDaysToDate(received, terms) : "");
  const ready = Boolean(supplier.trim() && billNo.trim() && received && received <= today)
    && linesValid(lines, { withCost: true })
    && paidPaisa !== null && paidPaisa >= 0 && !tooMuch
    && (paidPaisa === 0 || Boolean(method))
    && (owed === 0 || (Boolean(due) && due >= received));

  const submit = async () => {
    setBusy(true);
    setExisting(null);
    const { data, error } = await run<{ id: string; purchase_no: number }>("create_purchase", {
      p_shop_id: shopId,
      p_supplier_name: supplier,
      p_supplier_invoice_no: billNo,
      p_items: lines.map((l) => ({ product_id: l.product.id, qty: l.qty, unit_cost_paisa: lineCostPaisa(l) })),
      p_note: note || null,
      p_received_on: received,
      p_paid_paisa: paidPaisa,
      p_paid_from: paidPaisa ? method : null,
      p_pay_by: owed > 0 ? due : null,
    }, { refresh: false, silent: true });
    if (data) {
      toast.success(t("saved", { no: docNo("purchase", data.purchase_no) }));
      router.push(`/purchases/${data.id}`);
      router.refresh();
      return;
    }
    if (error?.code === "DUPLICATE_BILL") {
      // Show the bill that is already in, so the two can be compared.
      const { data: old } = await supabaseBrowser().from("purchases")
        .select("id, purchase_no, supplier_name, supplier_invoice_no, received_on, created_at")
        .eq("shop_id", shopId).is("voided_at", null)
        .ilike("supplier_invoice_no", billNo.trim().replace(/[\\%_]/g, "\\$&"))
        .ilike("supplier_name", supplier.trim().replace(/[\\%_]/g, "\\$&"))
        .limit(1).maybeSingle();
      if (old) setExisting({ ...old, date: old.received_on ?? old.created_at } as Existing);
      else toast.error(message(error));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (error) toast.error(message(error));
    setBusy(false);
  };

  return (
    <form className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void submit(); }}>
      {existing && (
        <Notice tone="danger" className="xl:col-span-2" action={<Button asChild size="sm" variant="outline"><Link href={`/purchases/${existing.id}`}>{t("openIt")}</Link></Button>}>
          {t("alreadyEntered", { bill: existing.supplier_invoice_no, supplier: existing.supplier_name, no: docNo("purchase", existing.purchase_no), date: formatDate(existing.date) })}
        </Notice>
      )}
      <Section>
        <div className="flex flex-col gap-5">
          <div className="grid gap-x-3 gap-y-5 md:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="supplier">{t("supplier")}</FieldLabel>
              <Input id="supplier" value={supplier} required onChange={(e) => setSupplier(e.target.value)} placeholder={t("supplierPlaceholder")} list="supplier-names" autoComplete="off" />
              {/* The name creates or finds the supplier, so offering the ones already
                  on the books keeps one trader from becoming three. */}
              <datalist id="supplier-names">
                {suppliers.map((s) => <option key={s.name} value={s.name} />)}
              </datalist>
            </Field>
            <Field>
              <FieldLabel htmlFor="supplier-inv">{t("supplierInvoice")}</FieldLabel>
              <Input id="supplier-inv" value={billNo} required onChange={(e) => setBillNo(e.target.value)} autoComplete="off" />
            </Field>
            <Field>
              <FieldLabel htmlFor="received-on">{t("receivedOn")}</FieldLabel>
              <DateInput id="received-on" value={received} required max={today} onChange={(e) => setReceived(e.target.value)} />
            </Field>
          </div>
          <ItemsEditor lines={lines} onChange={setLines} owners={[shopId]} stockShopId={shopId} withCost />
          <Field>
            <FieldLabel htmlFor="note">{tc("note")}</FieldLabel>
            <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={tc("notePlaceholder")} />
          </Field>
        </div>
      </Section>
      <Section title={t("payment")} className="xl:sticky xl:top-20">
        <div className="flex flex-col gap-4">
          <Sums items={[{ label: t("unitsReceived"), value: units }, { label: t("billTotal"), value: formatBDT(total), strong: true }]} />
          <Field>
            <FieldLabel htmlFor="paid-now">{t("paidNow")}</FieldLabel>
            <MoneyInput id="paid-now" value={paid} required onChange={(e) => setPaid(e.target.value)} aria-invalid={tooMuch || (paid !== "" && paidPaisa === null) || undefined} />
            {tooMuch && <p role="alert" className="text-sm text-danger-text">{t("paidTooMuch", { amount: formatBDT(total) })}</p>}
          </Field>
          <Field missing={tc("chooseOne")}>
            <FieldLabel htmlFor="paid-from">{t("paidFrom")}</FieldLabel>
            <NativeSelect id="paid-from" value={method} required={Boolean(paidPaisa)} disabled={!paidPaisa} onChange={(e) => setMethod(e.target.value as ShopPaymentMethod)}>
              <NativeSelectOption value="">{tc("choose")}</NativeSelectOption>
              {METHODS.map((m) => <NativeSelectOption key={m} value={m}>{tc(`paymentMethod.${m}`)}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Sums items={[{ label: t("stillOwed"), value: formatBDT(owed), strong: true }]} />
          {owed > 0 && (
            <Field>
              <FieldLabel htmlFor="pay-by">{t("payBy")}</FieldLabel>
              <DateInput id="pay-by" value={due} required min={received || undefined} onChange={(e) => setPayBy(e.target.value)} />
            </Field>
          )}
          <SaveButton type="submit" size="lg" className="w-full" ready={ready} reason={tooMuch ? t("paidTooMuch", { amount: formatBDT(total) }) : undefined} disabled={busy}>
            {busy ? tc("saving") : t("save")}
          </SaveButton>
        </div>
      </Section>
    </form>
  );
}
