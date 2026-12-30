"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { HandCoins, Pencil, UserPlus } from "@/components/icons";
import type { Customer } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CustomerForm } from "@/components/app/customer-form";
import { AccountPaymentDialog } from "@/components/app/account-payment";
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

/** CU3: take money from a customer: due first, anything more is kept as credit. */
export function TakePaymentButton({ customerId, due }: { customerId: string; due: number }) {
  const t = useTranslations("customers");
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <Button onClick={() => { setKey((k) => k + 1); setOpen(true); }}>
        <HandCoins /> {due > 0 ? t("takePayment") : t("addCredit")}
      </Button>
      <AccountPaymentDialog key={key} open={open} onOpenChange={setOpen} customerId={customerId} balance={due} />
    </>
  );
}
