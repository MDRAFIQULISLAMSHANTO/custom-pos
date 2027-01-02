"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatBDT, toTakaInput, tryTaka } from "@/lib/money";
import { openingState, type OpeningLine } from "@/lib/opening";
import type { OpeningStatus } from "@/lib/types";
import { useRpc } from "@/hooks/use-rpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Section } from "@/components/app/card-section";
import { MoneyInput } from "@/components/app/money-input";
import { SaveButton } from "@/components/app/save-button";

const COUNTED = new Set(["products", "stock"]);
const show = (item: string, v: number | null) => (v === null ? "—" : COUNTED.has(item) ? v.toLocaleString("en-IN") : formatBDT(v));
const VARIANT = { unchecked: "muted", changed: "warning", matches: "success", explained: "success" } as const;

/** What is owed and what was paid ahead, where one figure is the two together. */
export type OpeningSplit = Partial<Record<OpeningLine["item"], { owed: number; advance: number }>>;

export function OpeningChecklist({ shopId, status, readOnly, split = {} }: { shopId: string; status: OpeningStatus; readOnly: boolean; split?: OpeningSplit }) {
  const t = useTranslations("opening");
  const [line, setLine] = useState<OpeningLine | null>(null);
  const left = status.items.filter((i) => ["unchecked", "changed"].includes(openingState(i))).length;
  return (
    <Section title={t("compareTitle")} bodyClassName="p-0">
      {!readOnly && <p className="px-4 py-3 text-sm text-muted-foreground md:px-6">{t("compareBody")}</p>}
      <ul className="divide-y border-t">
        {status.items.map((i) => {
          const state = openingState(i);
          const now = i.value ?? i.now_value;
          const parts = split[i.item];
          return (
            <li key={i.item} className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-medium">{t(`item.${i.item}`)}</span>
                  <Badge variant={VARIANT[state]}>{t(`state.${state}`)}</Badge>
                </span>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm md:max-w-md">
                  <div><dt className="text-xs text-muted-foreground">{t("old")}</dt><dd className="tabular-nums">{show(i.item, i.old_value)}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">{i.item === "cash" ? t("countedNow") : t("inFaiyaz")}</dt><dd className="tabular-nums">{show(i.item, now)}</dd></div>
                </dl>
                {parts && parts.advance > 0 && <p className="text-xs text-muted-foreground">{t("split", { owed: formatBDT(parts.owed), advance: formatBDT(parts.advance) })}</p>}
                {i.reason && <p className="text-xs text-muted-foreground wrap-break-word">{t("reasonIs", { reason: i.reason })}</p>}
              </div>
              {!readOnly && (
                <Button variant="outline" size="sm" className="self-start md:self-center" aria-label={t("compareItem", { item: t(`item.${i.item}`) })} onClick={() => setLine(i)}>
                  {state === "unchecked" ? t("compare") : t("checkAgain")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {!readOnly && (
        <div className="flex flex-col gap-3 border-t px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
          <p className="text-sm text-muted-foreground" aria-live="polite">{left ? t("left", { count: left }) : t("ready")}</p>
          <SignOff shopId={shopId} left={left} />
        </div>
      )}
      {line && <CompareDialog key={line.item} shopId={shopId} line={line} onClose={() => setLine(null)} />}
    </Section>
  );
}

function CompareDialog({ shopId, line, onClose }: { shopId: string; line: OpeningLine; onClose: () => void }) {
  const t = useTranslations("opening");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const counted = COUNTED.has(line.item);
  const text = (v: number | null) => (v === null ? "" : counted ? String(v) : toTakaInput(v));
  const [old, setOld] = useState(text(line.old_value));
  const [now, setNow] = useState(text(line.now_value));
  const [reason, setReason] = useState(line.reason ?? "");
  const [busy, setBusy] = useState(false);
  const parse = (v: string) => (v.trim() === "" ? null : counted ? (/^\d{1,9}$/.test(v.trim()) ? Number(v) : null) : tryTaka(v));
  const oldValue = parse(old);
  const nowValue = line.value ?? parse(now);
  const difference = oldValue === null || nowValue === null ? null : nowValue - oldValue;
  const valid = oldValue !== null && oldValue >= 0 && nowValue !== null && (difference === 0 || reason.trim() !== "");
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t(`item.${line.item}`)}</DialogTitle>
          <DialogDescription>{t(`help.${line.item}`)}</DialogDescription>
        </DialogHeader>
        <form id="opening-line" className="flex flex-col gap-4" onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          setBusy(true);
          const { error } = await run("save_opening_check", {
            p_shop_id: shopId, p_item: line.item, p_old_value: oldValue,
            p_counted: line.value === null ? nowValue : null, p_reason: difference === 0 ? null : reason,
          }, { success: t("saved") });
          setBusy(false);
          if (!error) onClose();
        }}>
          <Field>
            <FieldLabel htmlFor="opening-old">{t("old")}</FieldLabel>
            {counted
              ? <Input id="opening-old" inputMode="numeric" value={old} onChange={(e) => setOld(e.target.value)} required aria-invalid={old !== "" && oldValue === null} autoComplete="off" />
              : <MoneyInput id="opening-old" value={old} onChange={(e) => setOld(e.target.value)} required aria-invalid={old !== "" && (oldValue === null || oldValue < 0)} />}
          </Field>
          {line.value === null ? (
            <Field>
              <FieldLabel htmlFor="opening-now">{t("countedNow")}</FieldLabel>
              <MoneyInput id="opening-now" value={now} onChange={(e) => setNow(e.target.value)} required aria-invalid={now !== "" && nowValue === null} />
            </Field>
          ) : (
            <p className="flex justify-between text-sm"><span className="text-muted-foreground">{t("inFaiyaz")}</span><span className="font-medium tabular-nums">{show(line.item, line.value)}</span></p>
          )}
          {difference !== null && (
            <p className="flex justify-between text-sm"><span className="text-muted-foreground">{t("difference")}</span><span className="font-medium tabular-nums">{show(line.item, difference)}</span></p>
          )}
          {difference !== null && difference !== 0 && (
            <Field>
              <FieldLabel htmlFor="opening-reason">{t("reason")}</FieldLabel>
              <Input id="opening-reason" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={300} />
              <FieldDescription>{t("reasonHint")}</FieldDescription>
            </Field>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{tc("cancel")}</Button>
          <SaveButton type="submit" form="opening-line" ready={valid} disabled={busy}>{t("save")}</SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SignOff({ shopId, left }: { shopId: string; left: number }) {
  const t = useTranslations("opening");
  const { run } = useRpc();
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <SaveButton ready={left === 0} reason={t("left", { count: left })} onClick={() => { setSure(false); setOpen(true); }}>{t("signOff")}</SaveButton>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("signTitle")}</DialogTitle>
            <DialogDescription>{t("signBody")}</DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-3 text-sm">
            <Checkbox checked={sure} onCheckedChange={(v) => setSure(v === true)} className="mt-0.5" />
            <span>{t("sure")}</span>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t("notYet")}</Button>
            <SaveButton ready={sure} reason={t("tickFirst")} disabled={busy} onClick={async () => {
              setBusy(true);
              const { error } = await run("sign_off_opening", { p_shop_id: shopId }, { success: t("signedTitle") });
              setBusy(false);
              if (!error) setOpen(false);
            }}>{t("signOff")}</SaveButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
