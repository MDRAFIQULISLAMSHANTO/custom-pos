"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { tryTaka, toTakaInput } from "@/lib/money";
import type { Customer } from "@/lib/types";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { MoneyInput } from "./money-input";
import { SaveButton } from "./save-button";

/** Add or edit a customer. Only admins see the due limit (staff can't set it). */
export function CustomerForm({
  shopId,
  customer,
  isAdmin,
  onSaved,
  onCancel,
  initialPhone,
}: {
  shopId: string;
  customer?: Customer;
  isAdmin: boolean;
  onSaved: (id: string) => void;
  onCancel?: () => void;
  initialPhone?: string;
}) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? initialPhone ?? "");
  const [address, setAddress] = useState(customer?.address ?? "");
  const [limit, setLimit] = useState(customer?.due_limit_paisa != null ? toTakaInput(customer.due_limit_paisa) : "");
  const [active, setActive] = useState(customer?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const limitPaisa = limit.trim() === "" ? null : tryTaka(limit);
  const badPhone = !/^\+?[0-9\s-]{6,18}$/.test(phone);
  const valid = Boolean(name.trim()) && !badPhone && (limit.trim() === "" || (limitPaisa !== null && limitPaisa >= 0));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        setBusy(true);
        const { data } = await run<string>("upsert_customer", {
          p_id: customer?.id ?? null,
          p_shop_id: shopId,
          p_name: name,
          p_phone: phone,
          p_address: address || null,
          p_due_limit_paisa: isAdmin ? limitPaisa : (customer?.due_limit_paisa ?? null),
          p_is_active: active,
        }, { success: t("saved") });
        setBusy(false);
        if (data) onSaved(data);
      }}
    >
      <Field>
        <FieldLabel htmlFor="c-name">{t("name")}</FieldLabel>
        <Input id="c-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </Field>
      <Field>
        <FieldLabel htmlFor="c-phone">{t("phone")}</FieldLabel>
        <Input id="c-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required aria-invalid={phone !== "" && badPhone} />
      </Field>
      <Field>
        <FieldLabel htmlFor="c-address">{t("address")}</FieldLabel>
        <Input id="c-address" value={address} onChange={(e) => setAddress(e.target.value)} />
      </Field>
      {isAdmin && (
        <Field>
          <FieldLabel htmlFor="c-limit">{t("dueLimit")}</FieldLabel>
          <MoneyInput id="c-limit" value={limit} onChange={(e) => setLimit(e.target.value)} className="max-w-48" aria-invalid={limit.trim() !== "" && limitPaisa === null} />
          <FieldDescription>{t("dueLimitHint")}</FieldDescription>
        </Field>
      )}
      {isAdmin && customer && (
        <label className="flex items-center gap-3 text-sm"><Switch checked={active} onCheckedChange={setActive} /> {t("active")}</label>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel}>{tc("cancel")}</Button>}
        <SaveButton type="submit" ready={valid} disabled={busy}>{busy ? tc("saving") : tc("save")}</SaveButton>
      </div>
    </form>
  );
}
