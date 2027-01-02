"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Search, SlidersHorizontal, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateInput } from "@/components/app/date-input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Segmented, SegmentedItem, TabBar } from "@/components/app/tabs";
import { presetRange } from "@/lib/params";

function useParamSetter() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (values: Record<string, string | null>) => {
    // The address bar, not `params`: a search waits a moment before it applies, and
    // another filter may have changed in between.
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(values)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    // Another filter means another list: start it from its first page.
    if (!("page" in values)) next.delete("page");
    start(() => router.replace(`${pathname}?${next.toString()}`));
  };
  return { set, pending, params };
}

const PRESETS = ["today", "yesterday", "last30", "thisMonth", "lastMonth", "thisYear"] as const;

export function PeriodFilter({ from, to, optional, plain }: {
  from: string | null;
  to: string | null;
  /** In a title row: no label on the box, its choice says it. */
  plain?: boolean;
  /** The list shows every date until one is chosen. */
  optional?: boolean;
}) {
  const t = useTranslations("common");
  const { set, pending } = useParamSetter();
  const any = optional && !from && !to;
  // The preset is where almost every visit starts, so it leads, and it shows
  // the period actually in force. A select stuck on "Period…" never told the
  // reader which range the figures below it were for.
  const preset = PRESETS.find((p) => {
    const r = presetRange(p);
    return r.from === from && r.to === to;
  });
  // The two dates show only for a range of one's own; a preset says it in one word.
  const [choosing, setChoosing] = useState(false);
  const current = choosing ? "custom" : any ? "any" : (preset ?? "custom");
  return (
    <div className={cn("flex w-full max-w-full flex-wrap items-end gap-3 md:w-auto", current === "custom" && "md:flex-nowrap")} aria-busy={pending}>
      <label className="field-box flex w-full min-w-0 flex-col md:w-44">
        <span className={plain ? "sr-only" : "box-label"}>{t("period")}</span>
        <NativeSelect
          className="w-full"
          value={current}
          onChange={(e) => {
            const p = e.target.value as (typeof PRESETS)[number] | "any" | "custom";
            setChoosing(p === "custom");
            if (p === "any") set({ from: null, to: null });
            else if (p !== "custom") set(presetRange(p));
          }}
        >
          {optional && <NativeSelectOption value="any">{t("anyTime")}</NativeSelectOption>}
          {PRESETS.map((p) => (
            <NativeSelectOption key={p} value={p}>{t(p)}</NativeSelectOption>
          ))}
          <NativeSelectOption value="custom">{t("custom")}</NativeSelectOption>
        </NativeSelect>
      </label>
      {current === "custom" && (
        // Side by side even at 360px: they are one range.
        <div className="flex min-w-0 flex-1 basis-full gap-2 md:flex-initial md:basis-auto">
          <label className="field-box flex min-w-0 flex-1 flex-col md:w-40 md:flex-initial">
            <span className="box-label">{t("from")}</span>
            <DateInput value={from ?? ""} max={to ?? undefined} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className="field-box flex min-w-0 flex-1 flex-col md:w-40 md:flex-initial">
            <span className="box-label">{t("to")}</span>
            <DateInput value={to ?? ""} min={from ?? undefined} onChange={(e) => set({ to: e.target.value })} />
          </label>
        </div>
      )}
    </div>
  );
}

export function ShopFilter({
  shops,
  value,
  allowAll = true,
  paramName = "shop",
  plain,
}: {
  shops: { id: string; name: string }[];
  value: string | null;
  allowAll?: boolean;
  paramName?: string;
  /** In a title row: no label on the box, its choice says it. */
  plain?: boolean;
}) {
  const t = useTranslations("common");
  const { set, pending } = useParamSetter();
  return (
    <label className={cn("field-box flex w-full flex-col md:w-48", plain && "md:w-44")} aria-busy={pending}>
      <span className={plain ? "sr-only" : "box-label"}>{t("shop")}</span>
      <NativeSelect className="w-full" value={value ?? ""} onChange={(e) => set({ [paramName]: e.target.value || null })}>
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
    <label className="field-box flex w-full flex-col md:w-44" aria-busy={pending}>
      <span className="box-label">{label}</span>
      <NativeSelect className="w-full" value={value ?? ""} onChange={(e) => set({ [paramName]: e.target.value || null })}>
        <NativeSelectOption value="">{allLabel}</NativeSelectOption>
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>{o.label}</NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  );
}

/** A list's search box. Applies shortly after the last key, or at once on Enter. */
export function SearchFilter({ placeholder, paramName = "q" }: { placeholder: string; paramName?: string }) {
  const t = useTranslations("common");
  const { set, pending, params } = useParamSetter();
  const applied = params.get(paramName) ?? "";
  const [value, setValue] = useState(applied);
  // Cleared or changed from outside (the Clear button, the back button): follow it.
  const [seen, setSeen] = useState(applied);
  if (seen !== applied) {
    setSeen(applied);
    if (applied !== value.trim()) setValue(applied);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const apply = (v: string) => {
    clearTimeout(timer.current);
    if (v.trim() !== applied) set({ [paramName]: v.trim() || null });
  };
  return (
    <form role="search" className="field-box min-w-0 flex-1" aria-busy={pending} onSubmit={(e) => { e.preventDefault(); apply(value); }}>
      <span className="box-label" aria-hidden>{t("search")}</span>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-subtle-foreground" aria-hidden />
        <Input
          value={value}
          onChange={(e) => {
            const v = e.target.value;
            setValue(v);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => apply(v), 350);
          }}
          placeholder={placeholder}
          aria-label={t("search")}
          enterKeyHint="search"
          className="pr-11 pl-12"
        />
        {value && (
          <button
            type="button"
            onClick={() => { setValue(""); apply(""); }}
            aria-label={t("clearSearch")}
            className="absolute top-1/2 right-1 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-subtle-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </form>
  );
}

/**
 * The top of a list's card: a long search box, then the drop-downs, then how many rows
 * are left. Put the `DataList` right after it and the two join into one card (globals.css). On a phone the drop-downs wait behind one button that says how
 * many are on, so the list itself starts on the first screen.
 */
export function FilterBar({
  search,
  pinned,
  keys = [],
  children,
  meta,
  note,
}: {
  /** Placeholder of the search box; leave out for a list without one. */
  search?: string;
  /** A filter that also shows on a phone without opening the rest. */
  pinned?: ReactNode;
  /** The search params `children` set, for the count and for Clear. */
  keys?: string[];
  children?: ReactNode;
  meta?: ReactNode;
  /** Said under the strip, such as that only the latest rows are shown. */
  note?: ReactNode;
}) {
  const t = useTranslations("common");
  const { set, params } = useParamSetter();
  const [open, setOpen] = useState(false);
  const on = keys.filter((k) => params.get(k)).length;
  const clearable = on > 0 || Boolean(search && params.get("q"));
  return (
    <div className="filter-card flex flex-col gap-3 print:hidden">
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
        {search && <div className="flex md:min-w-60 md:flex-1"><SearchFilter placeholder={search} /></div>}
        {pinned}
        {children && (
          <div className={cn("flex-col gap-3 md:contents", open ? "flex" : "hidden")}>{children}</div>
        )}
      </div>
      {(clearable || meta || children) && (
        <div className={cn("flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1", !clearable && !meta && "md:hidden")}>
          <span className="text-sm text-muted-foreground tabular-nums">{meta}</span>
          {clearable && (
            <Button type="button" variant="ghost" size="sm" onClick={() => set(Object.fromEntries([...keys, "q"].map((k) => [k, null])))}>
              <X /> {t("clearFilters")}
            </Button>
          )}
          {children && (
            <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="ml-auto md:hidden">
              <SlidersHorizontal /> {on > 0 ? t("filtersOn", { count: on }) : t("filters")}
            </Button>
          )}
        </div>
      )}
      {note && <p role="status" className="text-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

/** Takes the date filter off a list that has nothing in the chosen dates. */
export function ShowAllDates() {
  const t = useTranslations("common");
  const { set } = useParamSetter();
  return <Button type="button" variant="outline" onClick={() => set({ from: null, to: null, type: null })}>{t("showAllDates")}</Button>;
}

/** The last 1, 7 or 30 days, as one switch. */
export function DaysFilter({ value }: { value: number }) {
  const t = useTranslations("common");
  const { set } = useParamSetter();
  return (
    <Segmented type="single" value={String(value)} onValueChange={(v) => v && set({ days: v === "7" ? null : v })} aria-label={t("period")}>
      <SegmentedItem value="1">{t("days1")}</SegmentedItem>
      <SegmentedItem value="7">{t("days7")}</SegmentedItem>
      <SegmentedItem value="30">{t("days30")}</SegmentedItem>
    </Segmented>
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
 * changes what you are looking at, so it sits above the list card.
 */
export function TabFilter({
  value,
  options,
  paramName = "tab",
  label,
  className,
}: {
  value: string;
  options: { value: string; label: string; count?: number }[];
  paramName?: string;
  label?: string;
  className?: string;
}) {
  const { set } = useParamSetter();
  return <TabBar className={className} aria-label={label} value={value} options={options} onChange={(v) => set({ [paramName]: v })} />;
}
