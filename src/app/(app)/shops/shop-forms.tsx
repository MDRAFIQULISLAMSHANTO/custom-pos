"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Plus, Pencil, Scale, Wallet, RefreshCw, CalendarClock, BookOpen, PauseCircle, Play } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { formatBDT, tryTaka } from "@/lib/money";
import { addDaysToDate, businessDate, daysBetween, formatDate, todayDhaka } from "@/lib/dates";
import type { Shop, ShopPaymentMethod, ShopType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { ChoiceChip, ChoiceChips, Segmented, SegmentedItem } from "@/components/app/tabs";
import { MoneyInput } from "@/components/app/money-input";
import { Checkbox } from "@/components/ui/checkbox";
import { supabaseBrowser } from "@/lib/supabase/client";


/** How the opening button looks where it is placed: a dashboard keeps it quiet. */
type Trigger = { variant?: "default" | "outline"; size?: "default" | "sm" };

export function NewShopButton({ variant, size }: Trigger = {}) {
  const t = useTranslations("shops");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: "own_business" as Exclude<ShopType, "depot">, name: "", code: "", phone: "", address: "", expires: "" });
  const valid = form.name.trim() && /^[a-z0-9]{2,20}$/.test(form.code);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}><Plus /> {t("new")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("newTitle")}</DialogTitle></DialogHeader>
          <form className="flex flex-col gap-4" onSubmit={async (e) => {
            e.preventDefault();
            const { data } = await run<string>("create_shop", {
              p_type: form.type, p_name: form.name, p_code: form.code, p_address: form.address || null, p_phone: form.phone || null,
              p_expires_at: form.type === "own_business" && form.expires ? new Date(`${form.expires}T00:00:00+06:00`).toISOString() : null,
            }, { success: t("created"), refresh: false });
            if (data) {
              setOpen(false);
              router.push(`/shops/${data}?tab=users`);
            }
          }}>
            <Field>
              <FieldLabel>{t("type")}</FieldLabel>
              <Segmented type="single" value={form.type} onValueChange={(v) => v && setForm((f) => ({ ...f, type: v as typeof f.type }))}>
                <SegmentedItem value="own_business">{tc("shopType.own_business")}</SegmentedItem>
                <SegmentedItem value="partnership">{tc("shopType.partnership")}</SegmentedItem>
              </Segmented>
              <FieldDescription>{t("typeHint")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="s-name">{t("name")}</FieldLabel>
              <Input id="s-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="s-code">{t("code")}</FieldLabel>
              <Input id="s-code" value={form.code} autoCapitalize="none" className="font-mono" onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, "") }))} required />
              <FieldDescription>{t("codeHint")}</FieldDescription>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="s-phone">{t("phone")}</FieldLabel>
                <Input id="s-phone" type="tel" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              </Field>
              {form.type === "own_business" && (
                <Field>
                  <FieldLabel htmlFor="s-exp">{t("expiresOn")}</FieldLabel>
                  <Input id="s-exp" type="date" value={form.expires} min={todayDhaka()} onChange={(e) => setForm((f) => ({ ...f, expires: e.target.value }))} />
                </Field>
              )}
            </div>
            <Field>
              <FieldLabel htmlFor="s-address">{t("address")}</FieldLabel>
              <Input id="s-address" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
              <Button type="submit" disabled={!valid}>{tc("save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EditShopButton({ shop }: { shop: Shop }) {
  const t = useTranslations("shops");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const saved = { name: shop.name, phone: shop.phone ?? "", address: shop.address ?? "", active: shop.is_active };
  const [form, setForm] = useState(saved);
  return (
    <>
      <Button variant="outline" onClick={() => { setForm(saved); setOpen(true); }}><Pencil /> {t("edit")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("edit")}</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-4">
            <Field><FieldLabel htmlFor="e-name">{t("name")}</FieldLabel><Input id="e-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></Field>
            <Field><FieldLabel htmlFor="e-phone">{t("phone")}</FieldLabel><Input id="e-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} /></Field>
            <Field><FieldLabel htmlFor="e-address">{t("address")}</FieldLabel><Input id="e-address" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} /></Field>
            {shop.type !== "depot" && (
              <Field>
                <label className="flex items-center gap-3 text-sm">
                  <Switch checked={form.active} onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))} /> {t("active")}
                </label>
                <FieldDescription>{t("activeHint")}</FieldDescription>
              </Field>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <Button disabled={!form.name.trim()} onClick={async () => {
              const { error } = await run("update_shop", { p_shop_id: shop.id, p_name: form.name, p_address: form.address || null, p_phone: form.phone || null, p_is_active: form.active }, { success: t("updated") });
              if (!error) setOpen(false);
            }}>{tc("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const METHODS: ShopPaymentMethod[] = ["cash", "bkash", "nagad", "rocket", "bank"];

/** PY1: depot records a payment from a shop. */
type OpenCharge = { id: string; due_date: string; note: string | null; outstanding_paisa: number; days_overdue: number };

export function RecordPaymentButton({ shop, variant, size }: { shop: Shop } & Trigger) {
  const t = useTranslations("ledger");
  const td = useTranslations("dues");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<ShopPaymentMethod>("cash");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(todayDhaka());
  const [manual, setManual] = useState(false);
  const [charges, setCharges] = useState<OpenCharge[] | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const paisa = tryTaka(amount);

  // G2: by default a payment clears the oldest dues first, which is what the
  // trigger already does. Ticking charges overrides that for this payment.
  async function loadCharges() {
    setManual(true);
    if (charges) return;
    const { data } = await supabaseBrowser().rpc("shop_open_charges", { p_shop_id: shop.id });
    setCharges((data ?? []) as OpenCharge[]);
  }

  /** Spends the payment down the ticked charges, oldest first. */
  function allocation(total: number): { charge_entry_id: string; amount_paisa: number }[] {
    let left = total;
    const items: { charge_entry_id: string; amount_paisa: number }[] = [];
    for (const c of charges ?? []) {
      if (left <= 0) break;
      if (!picked[c.id]) continue;
      const take = Math.min(left, Number(c.outstanding_paisa));
      if (take > 0) {
        items.push({ charge_entry_id: c.id, amount_paisa: take });
        left -= take;
      }
    }
    return items;
  }

  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}><Wallet /> {t("recordPayment")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t("paymentTitle", { shop: shop.name })}</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-4">
            <Field>
              <FieldLabel>{tc("method")}</FieldLabel>
              <ChoiceChips type="single" value={method} onValueChange={(v) => v && setMethod(v as ShopPaymentMethod)}>
                {METHODS.map((m) => <ChoiceChip key={m} value={m}>{tc(`paymentMethod.${m}`)}</ChoiceChip>)}
              </ChoiceChips>
            </Field>
            <Field><FieldLabel htmlFor="pay-amount">{tc("amount")}</FieldLabel><MoneyInput id="pay-amount" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
            <Field><FieldLabel htmlFor="pay-ref">{tc("reference")}</FieldLabel><Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} className="font-mono" /></Field>
            <Field><FieldLabel htmlFor="pay-date">{t("receivedAt")}</FieldLabel><Input id="pay-date" type="date" value={date} max={todayDhaka()} onChange={(e) => setDate(e.target.value)} className="w-44" /></Field>
            <Field>
              <FieldLabel>{td("allocate")}</FieldLabel>
              <Segmented type="single" value={manual ? "manual" : "auto"}
                onValueChange={(v) => { if (v === "manual") void loadCharges(); else if (v) setManual(false); }}>
                <SegmentedItem value="auto">{td("allocateAuto")}</SegmentedItem>
                <SegmentedItem value="manual">{td("allocateManual")}</SegmentedItem>
              </Segmented>
              {manual && (
                <ul className="relative mt-2 max-h-56 divide-y overflow-y-auto rounded-lg border">
                  {(charges ?? []).length === 0 ? (
                    <li className="px-3 py-4 text-sm text-muted-foreground">{td("openChargesEmpty")}</li>
                  ) : (charges ?? []).map((c) => (
                    <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                      <Checkbox id={`alloc-${c.id}`} checked={!!picked[c.id]}
                        onCheckedChange={(v) => setPicked((p) => ({ ...p, [c.id]: v === true }))} />
                      <label htmlFor={`alloc-${c.id}`} className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm wrap-break-word">{c.note ?? t("type.invoice")}</span>
                        <span className="text-xs text-muted-foreground">
                          {Number(c.days_overdue) > 0
                            ? td("overdueBy", { days: Number(c.days_overdue) })
                            : td("dueOn", { date: formatDate(c.due_date) })}
                        </span>
                      </label>
                      <span className="money shrink-0 text-sm">{formatBDT(Number(c.outstanding_paisa))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <Button disabled={!paisa || paisa <= 0} onClick={async () => {
              const receivedAt = date === todayDhaka() ? null : new Date(`${date}T12:00:00+06:00`).toISOString();
              const { data } = await run<{ id: string; due_paisa: number }>("record_shop_payment", {
                p_shop_id: shop.id, p_method: method, p_amount_paisa: paisa, p_reference: reference || null, p_received_at: receivedAt, p_note: null,
              });
              if (data) {
                const items = manual ? allocation(paisa!) : null;
                if (items && items.length > 0) {
                  await run("allocate_shop_payment", { p_payment_id: data.id, p_items: items });
                }
                setOpen(false);
                setAmount("");
                setReference("");
                setManual(false);
                setPicked({});
                setCharges(null);
                toast.success(t("paymentSaved", { amount: formatBDT(data.due_paisa) }));
              }
            }}>{tc("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** G6: carry the paper khata over, aged from the date it is really as of. */
export function OpeningBalanceButton({ shop }: { shop: Shop }) {
  const t = useTranslations("dues");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [asOf, setAsOf] = useState(todayDhaka());
  const [note, setNote] = useState("");
  const paisa = tryTaka(amount);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><BookOpen /> {t("openingBalance")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("openingTitle")}</DialogTitle>
            <DialogDescription>{t("openingBody")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field><FieldLabel htmlFor="ob-amount">{tc("amount")}</FieldLabel><MoneyInput id="ob-amount" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
            <Field><FieldLabel htmlFor="ob-date">{t("asOf")}</FieldLabel><Input id="ob-date" type="date" value={asOf} max={todayDhaka()} onChange={(e) => setAsOf(e.target.value)} className="w-44" /></Field>
            <Field><FieldLabel htmlFor="ob-note">{tc("note")}</FieldLabel><Input id="ob-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <Button disabled={!paisa || paisa <= 0} onClick={async () => {
              const { error } = await run("record_opening_balance", {
                p_shop_id: shop.id, p_amount_paisa: paisa, p_as_of: asOf, p_note: note || null,
              }, { success: t("openingSaved") });
              if (!error) { setOpen(false); setAmount(""); setNote(""); }
            }}>{tc("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function AdjustmentButton({ shop }: { shop: Shop }) {
  const t = useTranslations("ledger");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const paisa = tryTaka(amount);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Scale /> {t("adjust")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("adjustTitle")}</DialogTitle>
            <DialogDescription>{t("adjustHint")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <Field><FieldLabel htmlFor="adj-amount">{tc("amount")}</FieldLabel><MoneyInput id="adj-amount" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="-500" /></Field>
            <Field><FieldLabel htmlFor="adj-note">{t("reason")}</FieldLabel><Input id="adj-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <Button disabled={!paisa || !note.trim()} onClick={async () => {
              const { error } = await run("record_ledger_adjustment", { p_shop_id: shop.id, p_amount_paisa: paisa, p_note: note }, { success: t("adjustSaved") });
              if (!error) { setOpen(false); setAmount(""); setNote(""); }
            }}>{tc("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}


/**
 * Pausing a shop used to be the bare "Active" switch in the edit dialog: one
 * tap, no confirmation, every user of that shop signed out mid-shift, and the
 * shop then told "your subscription expired", which was not what had happened.
 *
 * It is its own control now, in the subscription tab where the subscription
 * lives, and the confirmation says what is true now and what will be true
 * after — the only form of confirmation that actually prevents the mistake,
 * because "are you sure?" never told anyone what they were sure about.
 */
export function PauseSubscription({ shop, pausedSince }: { shop: Shop; pausedSince: string | null }) {
  const t = useTranslations("shops");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const credited = pausedSince ? Math.max(0, daysBetween(businessDate(new Date(pausedSince)), todayDhaka())) : 0;
  const newExpiry = shop.expires_at ? addDaysToDate(businessDate(new Date(shop.expires_at)), credited) : null;

  if (pausedSince) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4">
        <div className="flex items-start gap-2.5">
          <PauseCircle className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden />
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-[13px] leading-5 font-semibold text-warning-text">
              {t("pausedSince", { date: formatDate(pausedSince) })}
            </span>
            <span className="text-[13px] leading-5 text-warning-text/90">
              {t("pausedCredit", { days: credited })}
            </span>
          </div>
        </div>
        <AlertDialog open={open} onOpenChange={setOpen}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="sm" className="self-start"><Play /> {t("resume")}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("resumeTitle", { shop: shop.name })}</AlertDialogTitle>
              <AlertDialogDescription>
                {newExpiry
                  ? t("resumeBody", { days: credited, date: formatDate(newExpiry) })
                  : t("resumeBodyNoExpiry", { days: credited })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={async () => {
                  const { data } = await run<{ days_credited: number; expires_at: string | null }>(
                    "resume_subscription",
                    { p_shop_id: shop.id },
                  );
                  if (data) {
                    setOpen(false);
                    toast.success(
                      data.expires_at
                        ? t("resumed", { days: data.days_credited, date: formatDate(data.expires_at) })
                        : t("resumedNoExpiry", { days: data.days_credited }),
                    );
                  }
                }}
              >
                {t("resume")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <span className="text-card-title">{t("pauseTitle")}</span>
      <p className="text-[13px] leading-5 text-muted-foreground">{t("pauseBody")}</p>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger asChild>
          <Button variant="outline" size="sm" className="mt-1 self-start"><PauseCircle /> {t("pause")}</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("pauseConfirmTitle", { shop: shop.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("pauseConfirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          {/* What is true now, and what will be true after. */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl border bg-surface p-3 text-[13px]">
            <dt className="meta-label col-span-1">{t("pauseNow")}</dt>
            <dt className="meta-label col-span-1">{t("pauseAfter")}</dt>
            <dd className="text-muted-foreground">{t("pauseNowAccess")}</dd>
            <dd className="font-medium text-warning-text">{t("pauseAfterAccess")}</dd>
            <dd className="text-muted-foreground">
              {shop.expires_at ? t("pauseNowExpiry", { date: formatDate(shop.expires_at) }) : t("pauseNowNoExpiry")}
            </dd>
            <dd className="font-medium">{t("pauseAfterExpiry")}</dd>
          </dl>
          <Field>
            <FieldLabel htmlFor="pause-reason">{t("pauseReason")}</FieldLabel>
            <Input id="pause-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            <FieldDescription>{t("pauseReasonHint")}</FieldDescription>
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                const { error } = await run(
                  "pause_subscription",
                  { p_shop_id: shop.id, p_reason: reason.trim() || null },
                  { success: t("paused") },
                );
                if (!error) {
                  setOpen(false);
                  setReason("");
                }
              }}
            >
              {t("pause")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** AC2: renew an own-business subscription; the plan price is entered by hand (D3). */
export function RenewForm({ shop }: { shop: Shop }) {
  const t = useTranslations("shops");
  const { run } = useRpc();
  const [plan, setPlan] = useState<"monthly" | "yearly">("monthly");
  const [amount, setAmount] = useState("");
  const [expiry, setExpiry] = useState("");
  const paisa = tryTaka(amount);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Segmented type="single" value={plan} onValueChange={(v) => v && setPlan(v as typeof plan)} aria-label={t("plan")}>
          <SegmentedItem value="monthly">{t("plans.monthly")}</SegmentedItem>
          <SegmentedItem value="yearly">{t("plans.yearly")}</SegmentedItem>
        </Segmented>
        <Field><FieldLabel htmlFor="renew-amount">{t("renewAmount")}</FieldLabel><MoneyInput id="renew-amount" value={amount} onChange={(e) => setAmount(e.target.value)} className="max-w-48" /></Field>
        <Button className="self-start" disabled={paisa === null || paisa < 0} onClick={async () => {
          const { data } = await run<{ expires_at: string }>("renew_subscription", { p_shop_id: shop.id, p_plan: plan, p_amount_paisa: paisa, p_note: null });
          if (data) {
            setAmount("");
            toast.success(t("renewed", { date: formatDate(data.expires_at) }));
          }
        }}><RefreshCw /> {t("renew")}</Button>
      </div>
      <div className="flex flex-wrap items-end gap-3 border-t pt-4">
        <Field className="w-auto"><FieldLabel htmlFor="set-exp">{t("setExpiry")}</FieldLabel><Input id="set-exp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className="w-44" /></Field>
        <Button variant="outline" disabled={!expiry} onClick={() => run("set_shop_expiry", { p_shop_id: shop.id, p_expires_on: expiry }, { success: t("setExpiryDone") })}>
          <CalendarClock /> {t("setExpiry")}
        </Button>
      </div>
    </div>
  );
}

type RuleDef = { key: string; kind: "number" | "choice"; options?: string[] };

export function RulesForm({ shopId, defs, values, defaults }: { shopId: string | null; defs: RuleDef[]; values: Record<string, unknown>; defaults: Record<string, unknown> }) {
  const t = useTranslations("shops");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const show = (key: string, v: unknown) => (v === null || v === undefined ? "—" : t.has(`ruleValue.${String(v)}` as never) ? t(`ruleValue.${String(v)}` as never) : String(v));
  return (
    <ul className="divide-y overflow-hidden rounded-xl border">
      {defs.map((d) => {
        const current = values[d.key];
        return (
          <li key={d.key} className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
            <span className="text-sm font-medium">{t(`rule.${d.key}` as never)}</span>
            {d.kind === "choice" ? (
              <NativeSelect
                className="w-64"
                value={current === undefined ? "" : String(current)}
                onChange={(e) => {
                  const raw = e.target.value;
                  const value = raw === "" ? null : raw === "true" ? true : raw === "false" ? false : raw;
                  void run("set_business_rule", { p_key: d.key, p_shop_id: shopId, p_value: value }, { success: t("ruleSaved") });
                }}
              >
                {shopId && <NativeSelectOption value="">{t("useDefault", { value: show(d.key, defaults[d.key]) })}</NativeSelectOption>}
                {d.options?.map((o) => <NativeSelectOption key={o} value={o}>{show(d.key, o)}</NativeSelectOption>)}
              </NativeSelect>
            ) : (
              <form className="flex items-center gap-2" onSubmit={(e) => {
                e.preventDefault();
                const raw = String(new FormData(e.currentTarget).get("v") ?? "").trim();
                if (raw !== "" && !/^\d+(\.\d+)?$/.test(raw)) return;
                void run("set_business_rule", { p_key: d.key, p_shop_id: shopId, p_value: raw === "" ? null : Number(raw) }, { success: t("ruleSaved") });
              }}>
                <Input name="v" inputMode="decimal" defaultValue={current === undefined || current === null ? "" : String(current)} placeholder={shopId ? t("useDefault", { value: show(d.key, defaults[d.key]) }) : ""} className="w-48" />
                <Button type="submit" variant="outline" size="sm">{tc("save")}</Button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
