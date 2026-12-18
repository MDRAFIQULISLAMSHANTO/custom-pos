"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Segmented, SegmentedItem, TabBar } from "@/components/app/tabs";
import { presetRange } from "@/lib/params";

function useParamSetter() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (values: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(values)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    start(() => router.replace(`${pathname}?${next.toString()}`));
  };
  return { set, pending, params };
}

const PRESETS = ["today", "yesterday", "last30", "thisMonth", "lastMonth", "thisYear"] as const;

export function PeriodFilter({ from, to }: { from: string; to: string }) {
  const t = useTranslations("common");
  const { set, pending } = useParamSetter();
  // The preset is where almost every visit starts, so it leads, and it shows
  // the period actually in force. A select stuck on "Period…" never told the
  // reader which range the figures below it were for.
  const current = PRESETS.find((p) => {
    const r = presetRange(p);
    return r.from === from && r.to === to;
  });
  return (
    // max-w-full: as an item of a wrapping filter strip this row otherwise keeps
    // its one-line width (345px at 360) and pushes the page sideways instead
    // of letting the dates wrap under the period.
    <div className="flex max-w-full flex-wrap items-end gap-2" aria-busy={pending}>
      <label className="flex min-w-0 flex-col gap-1">
        <span className="meta-label">{t("period")}</span>
        <NativeSelect
          className="w-40"
          value={current ?? ""}
          onChange={(e) => {
            const p = e.target.value as (typeof PRESETS)[number];
            if (p) set(presetRange(p));
          }}
        >
          {!current && <NativeSelectOption value="">{t("custom")}</NativeSelectOption>}
          {PRESETS.map((p) => (
            <NativeSelectOption key={p} value={p}>{t(p)}</NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {/* Two dates side by side even at 360px: they are one range, and stacking
          them read as two unrelated questions. */}
      <div className="flex min-w-0 flex-1 basis-full gap-2 sm:flex-initial sm:basis-auto">
        <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial">
          <span className="meta-label">{t("from")}</span>
          <Input type="date" value={from} max={to} onChange={(e) => set({ from: e.target.value })} className="min-w-0 sm:w-40" />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial">
          <span className="meta-label">{t("to")}</span>
          <Input type="date" value={to} min={from} onChange={(e) => set({ to: e.target.value })} className="min-w-0 sm:w-40" />
        </label>
      </div>
    </div>
  );
}

export function ShopFilter({
  shops,
  value,
  allowAll = true,
  paramName = "shop",
}: {
  shops: { id: string; name: string }[];
  value: string | null;
  allowAll?: boolean;
  paramName?: string;
}) {
  const t = useTranslations("common");
  const { set, pending } = useParamSetter();
  return (
    <label className="flex flex-col gap-1" aria-busy={pending}>
      <span className="meta-label">{t("shop")}</span>
      <NativeSelect className="w-52" value={value ?? ""} onChange={(e) => set({ [paramName]: e.target.value || null })}>
        {allowAll && <NativeSelectOption value="">{t("allShops")}</NativeSelectOption>}
        {shops.map((s) => (
          <NativeSelectOption key={s.id} value={s.id}>{s.name}</NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}

/** One labelled drop-down bound to a search param; the empty option means "all". */
export function SelectFilter({
  label,
  paramName,
  value,
  allLabel,
  options,
}: {
  label: string;
  paramName: string;
  value: string | null;
  allLabel: string;
  options: { value: string; label: string }[];
}) {
  const { set, pending } = useParamSetter();
  return (
    <label className="flex flex-col gap-1" aria-busy={pending}>
      <span className="meta-label">{label}</span>
      <NativeSelect className="w-52" value={value ?? ""} onChange={(e) => set({ [paramName]: e.target.value || null })}>
        <NativeSelectOption value="">{allLabel}</NativeSelectOption>
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}

export function GroupFilter({ value }: { value: "day" | "month" | "year" }) {
  const t = useTranslations("common");
  const { set } = useParamSetter();
  return (
    <Segmented type="single" value={value} onValueChange={(v) => v && set({ group: v })} aria-label={t("period")}>
      <SegmentedItem value="day">{t("daily")}</SegmentedItem>
      <SegmentedItem value="month">{t("monthly")}</SegmentedItem>
      <SegmentedItem value="year">{t("yearly")}</SegmentedItem>
    </Segmented>
  );
}

/**
 * The view switch at the top of a screen. It is a tab bar, not a filter: it
 * changes what you are looking at, so it reads as a bar above the filter
 * strip rather than as another control inside it.
 */
export function TabFilter({
  value,
  options,
  paramName = "tab",
  label,
}: {
  value: string;
  options: { value: string; label: string; count?: number }[];
  paramName?: string;
  label?: string;
}) {
  const { set } = useParamSetter();
  return <TabBar aria-label={label} value={value} options={options} onChange={(v) => set({ [paramName]: v })} />;
}

/**
 * Ten report names in one wrapping row of pills was the densest thing on the
 * screen and told you nothing about where you were. On a wide screen they
 * become a rail you read down, the way the reports are grouped in the menu;
 * on a phone they stay a single scrolling strip.
 */
export function SectionNav({
  value,
  options,
  paramName = "tab",
}: {
  value: string;
  options: { value: string; label: string }[];
  paramName?: string;
}) {
  const { set } = useParamSetter();
  return (
    <>
      <div className="md:hidden">
        <TabBar value={value} options={options} onChange={(v) => set({ [paramName]: v })} />
      </div>
      <nav className="hidden md:sticky md:top-20 md:flex md:flex-col md:gap-0.5 md:self-start print:hidden">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-current={o.value === value ? "page" : undefined}
            onClick={() => set({ [paramName]: o.value })}
            className={cn(
              "flex h-9 items-center rounded-lg px-3 text-left text-[13px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground",
              o.value === value && "bg-primary font-semibold text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground",
            )}
          >
            <span className="truncate">{o.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
