"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, Pencil, Plus, Wallet } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { useDates } from "@/hooks/use-dates";
import { formatBDT, tryTaka } from "@/lib/money";
import { todayDhaka } from "@/lib/dates";
import type { ShopPaymentMethod } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DateInput } from "@/components/app/date-input";
import { SaveButton } from "@/components/app/save-button";
import { Sums } from "@/components/app/sums";
import { MoneyInput } from "@/components/app/money-input";

export type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  payment_terms_days: number | null;
  note: string | null;
  is_active: boolean;
};

const METHODS: ShopPaymentMethod[] = ["cash", "bkash", "nagad", "rocket", "bank"];

function emptyForm() {
  return { name: "", phone: "", address: "", terms: "", note: "", active: true };
}

/** One dialog for both adding and editing: the RPC takes the same shape either way. */
function SupplierDialog({ shopId, supplier, open, setOpen }: {
  shopId: string;
  supplier?: Supplier;
  open: boolean;
  setOpen: (v: boolean) => void;
}) {
  const t = useTranslations("suppliers");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [form, setForm] = useState(
    supplier
      ? {
          name: supplier.name,
          phone: supplier.phone ?? "",
          address: supplier.address ?? "",
          terms: supplier.payment_terms_days === null ? "" : String(supplier.payment_terms_days),
          note: supplier.note ?? "",
          active: supplier.is_active,
        }
      : emptyForm(),
  );
  const set = (k: keyof ReturnType<typeof emptyForm>, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  const terms = form.terms.trim() === "" ? null : Number(form.terms);
  const valid = form.name.trim().length > 0 && (terms === null || (Number.isInteger(terms) && terms >= 0));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{supplier ? t("editSupplier") : t("newSupplier")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="sp-name">{t("name")}</FieldLabel>
            <Input id="sp-name" required value={form.name} onChange={(e) => set("name", e.target.value)} placeholder={t("namePlaceholder")} autoFocus />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="sp-phone">{t("phone")}</FieldLabel>
              <Input id="sp-phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" className="money" />
            </Field>
            <Field>
              <FieldLabel htmlFor="sp-terms">{t("terms")}</FieldLabel>
              <Input id="sp-terms" aria-invalid={(terms !== null && !(Number.isInteger(terms) && terms >= 0)) || undefined} value={form.terms} onChange={(e) => set("terms", e.target.value)} inputMode="numeric" className="money" />
              <FieldDescription>{t("termsHint")}</FieldDescription>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="sp-address">{t("address")}</FieldLabel>
            <Input id="sp-address" value={form.address} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="sp-note">{tc("note")}</FieldLabel>
            <Input id="sp-note" value={form.note} onChange={(e) => set("note", e.target.value)} />
          </Field>
          {supplier && (
            <Field orientation="horizontal">
              <FieldLabel htmlFor="sp-active">{t("active")}</FieldLabel>
              <Switch id="sp-active" checked={form.active} onCheckedChange={(v) => set("active", v)} />
            </Field>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
          <SaveButton
            ready={valid}
            onClick={async () => {
              const { error } = await run("save_supplier", {
                p_shop_id: shopId,
                p_name: form.name,
                p_phone: form.phone || null,
                p_address: form.address || null,
                p_payment_terms_days: terms,
                p_note: form.note || null,
                p_supplier_id: supplier?.id ?? null,
                p_is_active: form.active,
              }, { success: t("saved") });
              if (!error) {
                setOpen(false);
                if (!supplier) setForm(emptyForm());
                router.refresh();
              }
            }}
          >
            {tc("save")}
          </SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewSupplierButton({ shopId }: { shopId: string }) {
  const t = useTranslations("suppliers");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus /> {t("newSupplier")}</Button>
      {open && <SupplierDialog shopId={shopId} open={open} setOpen={setOpen} />}
    </>
  );
}

export function EditSupplierButton({ shopId, supplier }: { shopId: string; supplier: Supplier }) {
  const t = useTranslations("suppliers");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Pencil /> {t("editSupplier")}</Button>
      {open && <SupplierDialog shopId={shopId} supplier={supplier} open={open} setOpen={setOpen} />}
    </>
  );
}

/** A bill still open, as `supplier_bills_due` gives it. */
export type OpenBill = { purchase_id: string; purchase_no: number; supplier_invoice_no: string | null; outstanding_paisa: number; due_date: string };

export function PaySupplierButton({ supplier, due, bill }: {
  supplier: Supplier;
  /** What is owed now; below zero is money already paid ahead. */
  due: number;
  /** The bill this payment goes to first. */
  bill: { name: string; payBy: string } | null;
}) {
  const t = useTranslations("suppliers");
  const tc = useTranslations("common");
  const { formatDate } = useDates();
  const { run } = useRpc();
  const today = todayDhaka();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<ShopPaymentMethod | "">("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(today);
  const [done, setDone] = useState<{ paid: number; method: ShopPaymentMethod; left: number; bill: string | null } | null>(null);
  const paisa = tryTaka(amount);
  const left = due - (paisa ?? 0);
  const ready = Boolean(paisa && paisa > 0 && method && date && date <= today);

  const start = () => { setDone(null); setAmount(""); setReference(""); setMethod(""); setDate(today); setOpen(true); };
  const save = async () => {
    if (busy || !method || !paisa) return;
    setBusy(true);
    const paidAt = date === today ? null : new Date(`${date}T12:00:00+06:00`).toISOString();
    const { data } = await run<{ due_paisa: number }>("record_supplier_payment", {
      p_supplier_id: supplier.id, p_method: method, p_amount_paisa: paisa,
      p_reference: reference || null, p_paid_at: paidAt, p_note: null,
    });
    if (data) setDone({ paid: paisa, method, left: Number(data.due_paisa), bill: bill?.name ?? null });
    setBusy(false);
  };
  /** What is left, or what is paid ahead when the payment is more than the balance. */
  const rest = (v: number) => (v < 0 ? { label: tc("advance"), value: formatBDT(-v) } : null);

  return (
    <>
      <Button size="lg" className="w-full" onClick={start}><Wallet /> {t("recordPayment")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          {done ? (
            <>
              <DialogHeader>
                <DialogTitle>{t("paymentRecorded")}</DialogTitle>
                <DialogDescription>{supplier.name}</DialogDescription>
              </DialogHeader>
              <Sums items={[
                { label: tc("paid"), value: formatBDT(done.paid), strong: true },
                { label: t("from"), value: tc(`paymentMethod.${done.method}`) },
                ...(done.bill ? [{ label: t("bill"), value: done.bill }] : []),
                rest(done.left) ?? { label: t("stillToPay"), value: formatBDT(done.left) },
              ]} />
              <p className="text-sm text-muted-foreground">{t("paymentWhere")}</p>
              <DialogFooter><Button onClick={() => setOpen(false)}>{tc("done")}</Button></DialogFooter>
            </>
          ) : (
            <form className="contents" onSubmit={(e) => { e.preventDefault(); if (ready) void save(); }}>
              <DialogHeader>
                <DialogTitle>{t("recordPayment")}</DialogTitle>
                <DialogDescription>{supplier.name}</DialogDescription>
              </DialogHeader>
              <Sums items={[
                ...(bill ? [{ label: t("bill"), value: bill.name }, { label: t("payBy"), value: formatDate(bill.payBy) }] : []),
                rest(due) ?? { label: t("stillToPay"), value: formatBDT(due), strong: true },
              ]} />
              <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="sp-pay">{tc("amount")}</FieldLabel>
                  <MoneyInput id="sp-pay" value={amount} required onChange={(e) => setAmount(e.target.value)} aria-invalid={(amount !== "" && !(paisa && paisa > 0)) || undefined} autoFocus />
                </Field>
                <Field>
                  <FieldLabel htmlFor="sp-paid">{tc("date")}</FieldLabel>
                  <DateInput id="sp-paid" value={date} required max={today} onChange={(e) => setDate(e.target.value)} />
                </Field>
                <Field missing={tc("chooseOne")}>
                  <FieldLabel htmlFor="sp-from">{t("paidFromLabel")}</FieldLabel>
                  <NativeSelect id="sp-from" value={method} required onChange={(e) => setMethod(e.target.value as ShopPaymentMethod)}>
                    <NativeSelectOption value="">{tc("choose")}</NativeSelectOption>
                    {METHODS.map((m) => <NativeSelectOption key={m} value={m}>{tc(`paymentMethod.${m}`)}</NativeSelectOption>)}
                  </NativeSelect>
                </Field>
                <Field>
                  <FieldLabel htmlFor="sp-ref">{tc("reference")}</FieldLabel>
                  <Input id="sp-ref" value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" />
                </Field>
              </div>
              <Sums items={[rest(left) ? { ...rest(left)!, strong: true } : { label: t("leftAfter"), value: formatBDT(left), strong: true }]} />
              <p className="text-sm text-muted-foreground">{t("paymentNote")}</p>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
                <SaveButton type="submit" ready={ready} disabled={busy}>{busy ? tc("saving") : t("recordPayment")}</SaveButton>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Carries the paper books over, aged from the date they are really as of. */
export function SupplierAdjustmentButton({ supplier }: { supplier: Supplier }) {
  const t = useTranslations("suppliers");
  const tc = useTranslations("common");
  const td = useTranslations("dues");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [asOf, setAsOf] = useState(todayDhaka());
  const [note, setNote] = useState("");
  const paisa = tryTaka(amount);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><BookOpen /> {t("adjustment")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("adjustmentTitle")}</DialogTitle>
            <DialogDescription>{t("adjustmentBody")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel htmlFor="sa-amount">{tc("amount")}</FieldLabel>
              <MoneyInput id="sa-amount" required value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
            </Field>
            <Field>
              <FieldLabel htmlFor="sa-date">{td("asOf")}</FieldLabel>
              <DateInput id="sa-date" required value={asOf} max={todayDhaka()} onChange={(e) => setAsOf(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor="sa-note">{tc("note")}</FieldLabel>
              <Input id="sa-note" required value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton
              ready={Boolean(paisa && paisa > 0 && note.trim() && asOf)}
              onClick={async () => {
                const { error } = await run("record_supplier_adjustment", {
                  p_supplier_id: supplier.id, p_amount_paisa: paisa, p_note: note, p_as_of: asOf,
                }, { success: t("adjustmentSaved") });
                if (!error) { setOpen(false); setAmount(""); setNote(""); }
              }}
            >
              {tc("save")}
            </SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
