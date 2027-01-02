"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { docNote } from "@/lib/doc-no";
import { toast } from "sonner";
import { Plus, Pencil, Scale, Wallet, BookOpen } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { formatBDT, tryTaka } from "@/lib/money";
import { addMonthsToDate, todayDhaka } from "@/lib/dates";
import { useDates } from "@/hooks/use-dates";
import type { Shop, ShopPaymentMethod, ShopType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Segmented, SegmentedItem } from "@/components/app/tabs";
import { DateInput } from "@/components/app/date-input";
import { SaveButton } from "@/components/app/save-button";
import { Sums } from "@/components/app/sums";
import { MoneyInput } from "@/components/app/money-input";
import { Checkbox } from "@/components/ui/checkbox";
import { supabaseBrowser } from "@/lib/supabase/client";


/** How the opening button looks where it is placed: a dashboard keeps it quiet. */
type Trigger = { variant?: "default" | "outline"; size?: "default" | "sm" };

type NewShop = { type: Exclude<ShopType, "depot">; name: string; code: string; phone: string; address: string; plan: "monthly" | "yearly"; starts: string };

export function NewShopButton({ variant, size }: Trigger = {}) {
  const t = useTranslations("shops");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const empty = (): NewShop => ({ type: "own_business", name: "", code: "", phone: "", address: "", plan: "monthly", starts: todayDhaka() });
  const [form, setForm] = useState<NewShop>(empty);
  const set = (change: Partial<NewShop>) => setForm((f) => ({ ...f, ...change }));
  const own = form.type === "own_business";
  const codeShort = form.code !== "" && !/^[a-z0-9]{2,20}$/.test(form.code);
  const ready = Boolean(form.name.trim() && form.code && !codeShort && (!own || form.starts));

  const save = async () => {
    setBusy(true);
    const ends = addMonthsToDate(form.starts, form.plan === "yearly" ? 12 : 1);
    const { data } = await run<string>("create_shop", {
      p_type: form.type, p_name: form.name, p_code: form.code, p_address: form.address || null, p_phone: form.phone || null,
      p_expires_at: own ? new Date(`${ends}T00:00:00+06:00`).toISOString() : null,
    }, { success: t("created"), refresh: false });
    if (data) {
      setOpen(false);
      router.push(`/shops/${data}?tab=users`);
    }
    setBusy(false);
  };
  return (
    <>
      <Button variant={variant} size={size} onClick={() => { setForm(empty()); setOpen(true); }}><Plus /> {t("new")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{t("newTitle")}</DialogTitle></DialogHeader>
          <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (ready && !busy) void save(); }}>
            <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="s-name">{t("name")}</FieldLabel>
                <Input id="s-name" value={form.name} onChange={(e) => set({ name: e.target.value })} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="s-code">{t("code")}</FieldLabel>
                <Input id="s-code" value={form.code} autoCapitalize="none" autoComplete="off" maxLength={20} aria-invalid={codeShort || undefined}
                  onChange={(e) => set({ code: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, "") })} required />
                {codeShort ? <p role="alert" className="text-sm text-danger-text">{t("codeShort")}</p> : <FieldDescription>{t("codeHint")}</FieldDescription>}
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              <span className="font-display text-sm font-medium">{t("workWith")}</span>
              <Segmented type="single" value={form.type} onValueChange={(v) => v && set({ type: v as NewShop["type"] })} aria-label={t("type")} className="w-full">
                <SegmentedItem value="own_business" className="flex-1">{tc("shopType.own_business")}</SegmentedItem>
                <SegmentedItem value="partnership" className="flex-1">{tc("shopType.partnership")}</SegmentedItem>
              </Segmented>
              <p className="text-sm text-muted-foreground">{t("typeHint")}</p>
            </div>
            <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
              {own && (
                <>
                  <Field>
                    <FieldLabel htmlFor="s-plan">{t("subscription")}</FieldLabel>
                    <NativeSelect id="s-plan" value={form.plan} onChange={(e) => set({ plan: e.target.value as NewShop["plan"] })}>
                      <NativeSelectOption value="monthly">{t("plans.monthly")}</NativeSelectOption>
                      <NativeSelectOption value="yearly">{t("plans.yearly")}</NativeSelectOption>
                    </NativeSelect>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="s-starts">{t("startsOn")}</FieldLabel>
                    <DateInput id="s-starts" value={form.starts} required onChange={(e) => set({ starts: e.target.value })} />
                  </Field>
                </>
              )}
              <Field>
                <FieldLabel htmlFor="s-phone">{t("phone")}</FieldLabel>
                <Input id="s-phone" type="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="s-address">{t("address")}</FieldLabel>
                <Input id="s-address" value={form.address} onChange={(e) => set({ address: e.target.value })} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
              <SaveButton type="submit" ready={ready} disabled={busy}>{busy ? tc("saving") : t("saveShop")}</SaveButton>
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
            <Field><FieldLabel htmlFor="e-name">{t("name")}</FieldLabel><Input id="e-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></Field>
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
            <SaveButton ready={Boolean(form.name.trim())} onClick={async () => {
              const { error } = await run("update_shop", { p_shop_id: shop.id, p_name: form.name, p_address: form.address || null, p_phone: form.phone || null, p_is_active: form.active }, { success: t("updated") });
              if (!error) setOpen(false);
            }}>{tc("save")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const METHODS: ShopPaymentMethod[] = ["cash", "bkash", "nagad", "rocket", "bank"];

/** PY1: depot records a payment from a shop. */
type OpenCharge = { id: string; due_date: string; note: string | null; outstanding_paisa: number; days_overdue: number };

export function RecordPaymentButton({ shop, due, variant, size }: { shop: Pick<Shop, "id" | "name">; due: number } & Trigger) {
  const t = useTranslations("ledger");
  const { formatDate } = useDates();
  const td = useTranslations("dues");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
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

  /** What is owed, or what is paid ahead once a payment passes it. */
  const balanceLine = (v: number, label: string) => (v < 0 ? { label: tc("advance"), value: formatBDT(-v) } : { label, value: formatBDT(v) });

  return (
    <>
      <Button variant={variant} size={size} onClick={() => setOpen(true)}><Wallet /> {t("recordPayment")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("paymentTitle")}</DialogTitle>
            <DialogDescription>{shop.name}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-5">
            <div className="grid gap-x-3 gap-y-5 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="pay-amount">{t("amountReceived")}</FieldLabel>
                <MoneyInput id="pay-amount" value={amount} required onChange={(e) => setAmount(e.target.value)} aria-invalid={(amount !== "" && !(paisa && paisa > 0)) || undefined} autoFocus />
              </Field>
              <Field>
                <FieldLabel htmlFor="pay-method">{t("receivedIn")}</FieldLabel>
                <NativeSelect id="pay-method" value={method} onChange={(e) => setMethod(e.target.value as ShopPaymentMethod)}>
                  {METHODS.map((m) => <NativeSelectOption key={m} value={m}>{tc(`paymentMethod.${m}`)}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="pay-date">{tc("date")}</FieldLabel>
                <DateInput id="pay-date" value={date} required max={todayDhaka()} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="pay-ref">{tc("reference")}</FieldLabel>
                <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} autoComplete="off" />
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              <Sums items={[balanceLine(due, t("owesNow")), { ...balanceLine(due - (paisa ?? 0), t("leftAfter")), strong: true }]} />
              {(paisa ?? 0) > Math.max(0, due) && <p role="status" className="text-sm text-warning-text">{t("advanceHint")}</p>}
            </div>
            <Field>
              <FieldLabel className="font-display text-sm font-medium">{td("allocate")}</FieldLabel>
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
                        <span className="text-sm wrap-break-word">{c.note ? docNote(c.note) : t("type.invoice")}</span>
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
            <p className="text-sm text-muted-foreground">{t("paymentNote")}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton ready={Boolean(paisa && paisa > 0 && date)} disabled={busy} onClick={async () => {
              setBusy(true);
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
              setBusy(false);
            }}>{busy ? tc("saving") : t("recordPayment")}</SaveButton>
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
            <Field><FieldLabel htmlFor="ob-amount">{tc("amount")}</FieldLabel><MoneyInput id="ob-amount" required value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
            <Field><FieldLabel htmlFor="ob-date">{t("asOf")}</FieldLabel><DateInput id="ob-date" required value={asOf} max={todayDhaka()} onChange={(e) => setAsOf(e.target.value)} /></Field>
            <Field><FieldLabel htmlFor="ob-note">{tc("note")}</FieldLabel><Input id="ob-note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton ready={Boolean(paisa && paisa > 0 && asOf)} onClick={async () => {
              const { error } = await run("record_opening_balance", {
                p_shop_id: shop.id, p_amount_paisa: paisa, p_as_of: asOf, p_note: note || null,
              }, { success: t("openingSaved") });
              if (!error) { setOpen(false); setAmount(""); setNote(""); }
            }}>{tc("save")}</SaveButton>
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
            <Field><FieldLabel htmlFor="adj-amount">{tc("amount")}</FieldLabel><MoneyInput id="adj-amount" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="-500" /></Field>
            <Field><FieldLabel htmlFor="adj-note">{t("reason")}</FieldLabel><Input id="adj-note" required value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton ready={Boolean(paisa && note.trim())} onClick={async () => {
              const { error } = await run("record_ledger_adjustment", { p_shop_id: shop.id, p_amount_paisa: paisa, p_note: note }, { success: t("adjustSaved") });
              if (!error) { setOpen(false); setAmount(""); setNote(""); }
            }}>{tc("save")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
