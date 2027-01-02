"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useDates } from "@/hooks/use-dates";
import { formatBDT, tryTaka } from "@/lib/money";
import { parseError } from "@/lib/errors";
import type { CashDrawers, Drawer } from "@/lib/types";
import { useErrorMessage, useRpc } from "@/hooks/use-rpc";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Section } from "@/components/app/card-section";
import { useIsAdmin } from "@/components/app/context";
import { Money } from "@/components/app/money";
import { MoneyInput } from "@/components/app/money-input";
import { PinField } from "@/components/app/pin-field";
import { SaveButton } from "@/components/app/save-button";

/** Start a shift, take over a drawer, or count and close your own. */
export function ShiftPanel({ shopId, state }: { shopId: string; state: CashDrawers }) {
  const mine = state.drawers.find((d) => d.mine);
  if (mine) return <CloseShift key={mine.shift_id} drawer={mine} />;
  return <OpenShift shopId={shopId} drawers={state.drawers} />;
}

function OpenShift({ shopId, drawers }: { shopId: string; drawers: Drawer[] }) {
  const t = useTranslations("cash");
  const free = drawers.find((d) => !d.shift_id);
  const [no, setNo] = useState((free ?? drawers[0])?.drawer_no ?? 1);
  const drawer = drawers.find((d) => d.drawer_no === no) ?? drawers[0];
  if (!drawer) return null;
  return (
    <Section title={drawer.shift_id ? t("takeTitle") : t("startTitle")}>
      <div className="flex flex-col gap-4">
        {drawers.length > 1 && (
          <Field>
            <FieldLabel htmlFor="shift-drawer">{t("drawerLabel")}</FieldLabel>
            <NativeSelect id="shift-drawer" value={String(no)} onChange={(e) => setNo(Number(e.target.value))}>
              {drawers.map((d) => (
                <NativeSelectOption key={d.drawer_no} value={String(d.drawer_no)}>
                  {d.shift_id ? t("drawerUsedBy", { no: d.drawer_no, name: d.staff_name ?? "" }) : t("drawer", { no: d.drawer_no })}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
        {drawer.shift_id
          ? <TakeOver key={drawer.shift_id} drawer={drawer} />
          : <StartShift key={drawer.drawer_no} shopId={shopId} drawer={drawer} />}
      </div>
    </Section>
  );
}

function StartShift({ shopId, drawer }: { shopId: string; drawer: Drawer }) {
  const t = useTranslations("cash");
  const { run, refreshing } = useRpc();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const paisa = tryTaka(amount);
  const valid = amount.trim() !== "" && paisa !== null && paisa >= 0;
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!valid) return;
      setBusy(true);
      await run("start_shift", { p_shop_id: shopId, p_drawer_no: drawer.drawer_no, p_opening_cash_paisa: paisa }, { success: t("started") });
      setBusy(false);
    }}>
      <p className="text-sm text-muted-foreground">{t("startBody")}</p>
      <Field>
        <FieldLabel htmlFor="opening-cash">{t("openingCash")}</FieldLabel>
        <MoneyInput id="opening-cash" value={amount} onChange={(e) => setAmount(e.target.value)} required aria-invalid={amount !== "" && (paisa === null || paisa < 0)} className="h-12 max-w-64 text-lg" />
        <FieldDescription>{t("zeroHint")}</FieldDescription>
      </Field>
      <SaveButton type="submit" size="lg" className="self-start" ready={valid} disabled={busy || refreshing}>{t("start")}</SaveButton>
    </form>
  );
}

function TakeOver({ drawer }: { drawer: Drawer }) {
  const t = useTranslations("cash");
  const { formatDateTime } = useDates();
  const message = useErrorMessage();
  const isAdmin = useIsAdmin();
  const { run, refreshing } = useRpc();
  const [amount, setAmount] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paisa = tryTaka(amount);
  const valid = amount.trim() !== "" && paisa !== null && paisa >= 0 && agreed && (isAdmin || pin.length === 6);
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault();
      if (!valid) return;
      setBusy(true);
      setError(null);
      const { data } = await run<{ ok: boolean; error?: string }>("take_over_shift",
        { p_shift_id: drawer.shift_id, p_counted_cash_paisa: paisa, p_pin: isAdmin ? null : pin }, { refresh: true });
      setBusy(false);
      setPin("");
      if (data && !data.ok) setError(message(parseError(data.error)));
    }}>
      <p className="text-sm text-muted-foreground">
        {t("takeBody", { name: drawer.staff_name ?? "", time: drawer.opened_at ? formatDateTime(drawer.opened_at) : "" })}
      </p>
      <Field>
        <FieldLabel htmlFor="handover-cash">{t("countedTogether")}</FieldLabel>
        <MoneyInput id="handover-cash" value={amount} onChange={(e) => setAmount(e.target.value)} required aria-invalid={amount !== "" && (paisa === null || paisa < 0)} className="h-12 max-w-64 text-lg" />
        <FieldDescription>{t("zeroHint")}</FieldDescription>
      </Field>
      <label className="flex items-start gap-3 text-sm">
        <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} className="mt-0.5" />
        <span>{t("bothAgree")}</span>
      </label>
      {!isAdmin && (
        <Field>
          <FieldLabel>{t("adminPin")}</FieldLabel>
          <PinField value={pin} onChange={setPin} label={t("adminPin")} disabled={busy} />
        </Field>
      )}
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      <SaveButton type="submit" size="lg" className="h-auto min-h-11 self-start whitespace-normal" ready={valid}
        reason={paisa === null || paisa < 0 ? undefined : !agreed ? t("agreeFirst") : t("pinFirst")} disabled={busy || refreshing}>{t("take")}</SaveButton>
    </form>
  );
}

function CloseShift({ drawer }: { drawer: Drawer }) {
  const t = useTranslations("cash");
  const { formatDateTime } = useDates();
  const tc = useTranslations("common");
  const { run, refreshing } = useRpc();
  const [amount, setAmount] = useState("");
  const [confirm, setConfirm] = useState(false);
  const paisa = tryTaka(amount);
  const valid = amount.trim() !== "" && paisa !== null && paisa >= 0;
  return (
    <Section title={t("drawer", { no: drawer.drawer_no })} actions={<Badge variant="success">{t("shiftOpen")}</Badge>}>
      <dl className="mb-5 grid grid-cols-2 gap-4 text-sm">
        <div><dt className="field-label">{t("startedAt")}</dt><dd className="font-display font-medium">{drawer.opened_at ? formatDateTime(drawer.opened_at) : "—"}</dd></div>
        <div><dt className="field-label">{t("openingCash")}</dt><dd className="font-display font-medium"><Money paisa={drawer.opening_cash_paisa} /></dd></div>
      </dl>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) setConfirm(true); }}>
        <Field>
          <FieldLabel htmlFor="closing-cash">{t("counted")}</FieldLabel>
          <MoneyInput id="closing-cash" value={amount} onChange={(e) => setAmount(e.target.value)} required aria-invalid={amount !== "" && (paisa === null || paisa < 0)} className="h-12 max-w-64 text-lg" />
          <FieldDescription>{t("shiftCountHint")}</FieldDescription>
        </Field>
        <SaveButton type="submit" size="lg" className="self-start" ready={valid} disabled={refreshing}>{t("closeShift")}</SaveButton>
      </form>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle", { amount: formatBDT(paisa ?? 0) })}</AlertDialogTitle>
            <AlertDialogDescription>{t("shiftConfirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => run("close_shift", { p_shift_id: drawer.shift_id, p_counted_cash_paisa: paisa, p_note: null }, { success: t("shiftClosed") })}>
              {t("closeShift")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}
