"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { HandCoins, Pencil, UserPlus } from "lucide-react";
import { formatBDT, tryTaka, toTakaInput } from "@/lib/money";
import type { CollectMethod, Customer } from "@/lib/types";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ChoiceChip, ChoiceChips } from "@/components/app/tabs";
import { CustomerForm } from "@/components/app/customer-form";
import { MoneyInput } from "@/components/app/money-input";
import { useIsAdmin } from "@/components/app/context";

export function AddCustomerButton({ shopId }: { shopId: string }) {
  const t = useTranslations("customers");
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}><UserPlus /> {t("add")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("addTitle")}</DialogTitle></DialogHeader>
          <CustomerForm shopId={shopId} isAdmin={isAdmin} onCancel={() => setOpen(false)} onSaved={(id) => { setOpen(false); router.push(`/customers/${id}`); }} />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EditCustomerButton({ customer }: { customer: Customer }) {
  const t = useTranslations("customers");
  const isAdmin = useIsAdmin();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Pencil /> {t("editTitle")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("editTitle")}</DialogTitle></DialogHeader>
          <CustomerForm shopId={customer.shop_id} customer={customer} isAdmin={isAdmin} onCancel={() => setOpen(false)} onSaved={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

const METHODS: CollectMethod[] = ["cash", "bkash", "nagad", "rocket", "card_bank"];

/** CU3: collect a due payment from a customer (any shop user). */
export function TakePaymentButton({ customerId, due }: { customerId: string; due: number }) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<CollectMethod>("cash");
  const [amount, setAmount] = useState(toTakaInput(Math.max(0, due)));
  const [reference, setReference] = useState("");
  const paisa = tryTaka(amount);
  return (
    <>
      <Button disabled={due <= 0} onClick={() => { setAmount(toTakaInput(Math.max(0, due))); setOpen(true); }}><HandCoins /> {t("takePayment")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("paymentTitle")}</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">{t("due")}: {formatBDT(due)}</p>
            <ChoiceChips type="single" value={method} onValueChange={(v) => v && setMethod(v as CollectMethod)} >
              {METHODS.map((m) => <ChoiceChip key={m} value={m}>{tc(`paymentMethod.${m}`)}</ChoiceChip>)}
            </ChoiceChips>
            <Field><FieldLabel htmlFor="cp-amount">{tc("amount")}</FieldLabel><MoneyInput id="cp-amount" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
            {method !== "cash" && <Field><FieldLabel htmlFor="cp-ref">{tc("reference")}</FieldLabel><Input id="cp-ref" value={reference} onChange={(e) => setReference(e.target.value)} className="font-mono" /></Field>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <Button disabled={!paisa || paisa <= 0 || paisa > due} onClick={async () => {
              const { data } = await run<{ due_paisa: number }>("record_customer_payment", { p_customer_id: customerId, p_method: method, p_amount_paisa: paisa, p_reference: reference || null });
              if (data) {
                setOpen(false);
                toast.success(t("paymentSaved", { amount: formatBDT(data.due_paisa) }));
              }
            }}>{tc("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
