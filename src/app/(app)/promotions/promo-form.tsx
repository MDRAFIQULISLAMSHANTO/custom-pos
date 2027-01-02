"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Pause, Pencil, Play, Plus } from "@/components/icons";
import { toTakaInput, tryTaka } from "@/lib/money";
import { todayDhaka } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/app/date-input";
import { MoneyInput } from "@/components/app/money-input";
import { SaveButton } from "@/components/app/save-button";
import { ChoiceChip, ChoiceChips, Segmented, SegmentedItem } from "@/components/app/tabs";

export type Campaign = {
  id: string; owner_shop_id: string; name: string; code: string; kind: "percent" | "fixed";
  percent: number | null; amount_paisa: number | null; max_discount_paisa: number | null; min_bill_paisa: number | null;
  all_shops: boolean; starts_on: string; ends_on: string | null; max_uses: number | null;
  once_per_customer: boolean; is_active: boolean; shopIds: string[]; categoryIds: string[];
};
type Option = { id: string; name: string };

const CODE = /^[A-Z0-9]{3,20}$/;
const normalCode = (code: string) => code.toUpperCase().replace(/\s/g, "");
const whole = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);
const optionalMoney = (v: string) => (v.trim() === "" ? null : tryTaka(v));

/**
 * New or edit. The depot picks the shops a campaign runs at; a shop's own
 * campaign runs at that shop only, so it has no shop list.
 */
export function PromoFormButton({
  ownerShopId,
  isDepot,
  shops,
  categories,
  campaign,
}: {
  ownerShopId: string;
  isDepot: boolean;
  shops: Option[];
  categories: Option[];
  campaign?: Campaign;
}) {
  const t = useTranslations("promotions");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const blank = () => ({
    name: campaign?.name ?? "",
    code: campaign?.code ?? "",
    kind: campaign?.kind ?? ("percent" as const),
    percent: campaign?.percent ? String(campaign.percent) : "",
    amount: campaign?.amount_paisa ? toTakaInput(campaign.amount_paisa) : "",
    max: campaign?.max_discount_paisa ? toTakaInput(campaign.max_discount_paisa) : "",
    min: campaign?.min_bill_paisa ? toTakaInput(campaign.min_bill_paisa) : "",
    allShops: campaign ? campaign.all_shops : true,
    shopIds: campaign?.shopIds ?? [],
    byCategory: (campaign?.categoryIds.length ?? 0) > 0,
    categoryIds: campaign?.categoryIds ?? [],
    starts: campaign?.starts_on ?? todayDhaka(),
    ends: campaign?.ends_on ?? "",
    maxUses: campaign?.max_uses ? String(campaign.max_uses) : "",
    oncePerCustomer: campaign?.once_per_customer ?? false,
  });
  const [f, setF] = useState(blank);
  const set = (patch: Partial<ReturnType<typeof blank>>) => setF((x) => ({ ...x, ...patch }));
  const toggle = (list: string[], id: string, on: boolean) => (on ? [...new Set([...list, id])] : list.filter((x) => x !== id));

  const code = normalCode(f.code);
  const percent = whole(f.percent);
  const amount = tryTaka(f.amount);
  const max = optionalMoney(f.max);
  const min = optionalMoney(f.min);
  const maxUses = f.maxUses.trim() === "" ? null : whole(f.maxUses);
  const bad = {
    name: f.name.trim() === "",
    code: !CODE.test(code),
    percent: f.kind === "percent" && (percent === null || percent < 1 || percent > 100),
    amount: f.kind === "fixed" && (amount === null || amount <= 0),
    max: f.kind === "percent" && f.max.trim() !== "" && (max === null || max <= 0),
    min: f.min.trim() !== "" && (min === null || min < 0),
    shops: isDepot && !f.allShops && f.shopIds.length === 0,
    categories: f.byCategory && f.categoryIds.length === 0,
    ends: f.ends !== "" && f.ends < f.starts,
    maxUses: f.maxUses.trim() !== "" && (maxUses === null || maxUses <= 0),
  };
  const valid = Object.values(bad).every((b) => !b) && f.starts !== "";

  const save = async () => {
    if (!valid) return;
    setBusy(true);
    const { error } = await run<string>("save_promo_campaign", {
      p_id: campaign?.id ?? null,
      p_owner_shop_id: campaign?.owner_shop_id ?? ownerShopId,
      p_name: f.name.trim(),
      p_code: code,
      p_kind: f.kind,
      p_percent: f.kind === "percent" ? percent : null,
      p_amount_paisa: f.kind === "fixed" ? amount : null,
      p_max_discount_paisa: f.kind === "percent" ? max : null,
      p_min_bill_paisa: min && min > 0 ? min : null,
      p_all_shops: isDepot ? f.allShops : false,
      p_shop_ids: isDepot && !f.allShops ? f.shopIds : [],
      p_category_ids: f.byCategory ? f.categoryIds : [],
      p_starts_on: f.starts,
      p_ends_on: f.ends || null,
      p_max_uses: maxUses,
      p_once_per_customer: f.oncePerCustomer,
      p_is_active: campaign?.is_active ?? true,
    }, { success: campaign ? t("saved") : t("created") });
    setBusy(false);
    if (!error) setOpen(false);
  };

  // `relative` keeps each checkbox's hidden form input (absolutely positioned) inside
  // the list's scroll box; without it they stretch the dialog far below its buttons.
  const checklist = (name: string, options: Option[], picked: string[], onChange: (ids: string[]) => void, invalid: boolean) => (
    <ul className={cn("relative mt-1 max-h-48 divide-y overflow-y-auto rounded-lg border", invalid && "border-danger")}>
      {options.map((o) => (
        <li key={o.id} className="flex items-center gap-3 px-3 py-2">
          <Checkbox id={`${name}-${o.id}`} checked={picked.includes(o.id)} onCheckedChange={(v) => onChange(toggle(picked, o.id, v === true))} />
          <label htmlFor={`${name}-${o.id}`} className="min-w-0 flex-1 text-sm wrap-break-word">{o.name}</label>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      {campaign ? (
        <Button variant="ghost" size="icon-sm" onClick={() => { setF(blank()); setOpen(true); }} aria-label={t("edit", { code: campaign.code })}>
          <Pencil />
        </Button>
      ) : (
        <Button onClick={() => { setF(blank()); setOpen(true); }}><Plus /> {t("new")}</Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{campaign ? t("editTitle", { code: campaign.code }) : t("newTitle")}</DialogTitle>
            <DialogDescription>{isDepot ? t("formBodyDepot") : t("formBodyShop")}</DialogDescription>
          </DialogHeader>
          <form id="promo-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <Field>
              <FieldLabel htmlFor="promo-name">{t("name")}</FieldLabel>
              <Input id="promo-name" value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} required placeholder={t("namePlaceholder")} autoFocus />
            </Field>
            <Field>
              <FieldLabel htmlFor="promo-code">{t("code")}</FieldLabel>
              <Input id="promo-code" value={f.code} onChange={(e) => set({ code: e.target.value })} maxLength={24} required
                className="font-mono uppercase tracking-wider" autoCapitalize="characters" autoComplete="off"
                aria-invalid={f.code !== "" && bad.code} placeholder={t("codePlaceholder")} />
              <FieldDescription>{t("codeHint")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>{t("discount")}</FieldLabel>
              <ChoiceChips type="single" value={f.kind} onValueChange={(v) => v && set({ kind: v as "percent" | "fixed" })} aria-label={t("discount")}>
                <ChoiceChip value="percent">{t("kind.percent")}</ChoiceChip>
                <ChoiceChip value="fixed">{t("kind.fixed")}</ChoiceChip>
              </ChoiceChips>
            </Field>
            {f.kind === "percent" ? (
              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel htmlFor="promo-percent">{t("percent")}</FieldLabel>
                  <Input id="promo-percent" inputMode="numeric" value={f.percent} onChange={(e) => set({ percent: e.target.value })} required
                    aria-invalid={f.percent !== "" && bad.percent} placeholder="10" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="promo-max">{t("maxDiscount")}</FieldLabel>
                  <MoneyInput id="promo-max" value={f.max} onChange={(e) => set({ max: e.target.value })} aria-invalid={bad.max} />
                </Field>
                <FieldDescription className="col-span-2">{t("maxHint")}</FieldDescription>
              </div>
            ) : (
              <Field>
                <FieldLabel htmlFor="promo-amount">{t("amountOff")}</FieldLabel>
                <MoneyInput id="promo-amount" value={f.amount} onChange={(e) => set({ amount: e.target.value })} required aria-invalid={f.amount !== "" && bad.amount} />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="promo-min">{t("minBill")}</FieldLabel>
              <MoneyInput id="promo-min" value={f.min} onChange={(e) => set({ min: e.target.value })} aria-invalid={bad.min} />
              <FieldDescription>{t("minHint")}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>{t("appliesTo")}</FieldLabel>
              <Segmented type="single" value={f.byCategory ? "categories" : "bill"} onValueChange={(v) => v && set({ byCategory: v === "categories" })} aria-label={t("appliesTo")}>
                <SegmentedItem value="bill">{t("wholeBill")}</SegmentedItem>
                <SegmentedItem value="categories" disabled={categories.length === 0}>{t("someCategories")}</SegmentedItem>
              </Segmented>
              {f.byCategory && checklist("promo-cat", categories, f.categoryIds, (ids) => set({ categoryIds: ids }), bad.categories)}
              <FieldDescription>{t("giftsHint")}</FieldDescription>
            </Field>
            {isDepot && (
              <Field>
                <FieldLabel>{t("shops")}</FieldLabel>
                <Segmented type="single" value={f.allShops ? "all" : "some"} onValueChange={(v) => v && set({ allShops: v === "all" })} aria-label={t("shops")}>
                  <SegmentedItem value="all">{t("allShops")}</SegmentedItem>
                  <SegmentedItem value="some">{t("someShops")}</SegmentedItem>
                </Segmented>
                {!f.allShops && checklist("promo-shop", shops, f.shopIds, (ids) => set({ shopIds: ids }), bad.shops)}
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="promo-starts">{t("starts")}</FieldLabel>
                <DateInput id="promo-starts" value={f.starts} onChange={(e) => set({ starts: e.target.value })} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="promo-ends">{t("ends")}</FieldLabel>
                <DateInput id="promo-ends" value={f.ends} min={f.starts} onChange={(e) => set({ ends: e.target.value })} aria-invalid={bad.ends} />
              </Field>
              <FieldDescription className="col-span-2">{t("endsHint")}</FieldDescription>
            </div>
            <Field>
              <FieldLabel htmlFor="promo-uses">{t("maxUses")}</FieldLabel>
              <Input id="promo-uses" inputMode="numeric" value={f.maxUses} onChange={(e) => set({ maxUses: e.target.value })} aria-invalid={bad.maxUses} className="w-32" />
              <FieldDescription>{t("maxUsesHint")}</FieldDescription>
            </Field>
            <div className="flex items-start gap-3">
              <Checkbox id="promo-once" checked={f.oncePerCustomer} onCheckedChange={(v) => set({ oncePerCustomer: v === true })} className="mt-0.5" />
              <label htmlFor="promo-once" className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{t("oncePerCustomer")}</span>
                <span className="text-xs text-muted-foreground">{t("oncePerCustomerHint")}</span>
              </label>
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{tc("cancel")}</Button>
            <SaveButton type="submit" form="promo-form" ready={valid} reason={bad.shops ? t("pickShop") : bad.categories ? t("pickCategory") : undefined} disabled={busy}>{campaign ? tc("save") : t("create")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PromoActiveButton({ id, code, active }: { id: string; code: string; active: boolean }) {
  const t = useTranslations("promotions");
  const { run } = useRpc();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      disabled={busy}
      aria-label={active ? t("pause", { code }) : t("resume", { code })}
      onClick={async () => {
        setBusy(true);
        await run("set_promo_active", { p_id: id, p_active: !active }, { success: active ? t("paused") : t("resumed") });
        setBusy(false);
      }}
    >
      {active ? <Pause /> : <Play />}
    </Button>
  );
}
