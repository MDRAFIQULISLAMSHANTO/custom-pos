"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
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
    // The address bar, not `params`: a search waits a moment before it applies, and
    // another filter may have changed in between.
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(values)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    start(() => router.replace(`${pathname}?${next.toString()}`));
  };
  return { set, pending, params };
}

const PRESETS = ["today", "yesterday", "last30", "thisMonth", "lastMonth", "thisYear"] as const;

export function PeriodFilter({ from, to, optional }: {
  from: string | null;
  to: string | null;
  /** The list shows every date until one is chosen. */
  optional?: boolean;
}) {
  const t = useTranslations("common");
  const { set, pending } = useParamSetter();
  const any = optional && !from && !to;
  // The preset is where almost every visit starts, so it leads, and it shows
  // the period actually in force. A select stuck on "Period…" never told the
  // reader which range the figures below it were for.
  const current = any ? "any" : PRESETS.find((p) => {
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
            const p = e.target.value as (typeof PRESETS)[number] | "any" | "";
            if (p === "any") set({ from: null, to: null });
            else if (p) set(presetRange(p));
          }}
        >
          {optional && <NativeSelectOption value="any">{t("anyTime")}</NativeSelectOption>}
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
          <Input type="date" value={from ?? ""} max={to ?? undefined} onChange={(e) => set({ from: e.target.value })} className="min-w-0 sm:w-40" />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-initial">
          <span className="meta-label">{t("to")}</span>
          <Input type="date" value={to ?? ""} min={from ?? undefined} onChange={(e) => set({ to: e.target.value })} className="min-w-0 sm:w-40" />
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
    <label className="flex w-full flex-col gap-1 md:w-auto" aria-busy={pending}>
      <span className="meta-label">{t("shop")}</span>
      <NativeSelect className="w-full md:w-52" value={value ?? ""} onChange={(e) => set({ [paramName]: e.target.value || null })}>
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
    <label className="flex w-full flex-col gap-1 md:w-auto" aria-busy={pending}>
      <span className="meta-label">{label}</span>
      <NativeSelect className="w-full md:w-52" value={value ?? ""} onChange={(e) => set({ [paramName]: e.target.value || null })}>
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
    <form role="search" className="relative min-w-0 flex-1 md:w-72 md:flex-none" aria-busy={pending} onSubmit={(e) => { e.preventDefault(); apply(value); }}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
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
        className="px-9"
      />
      {value && (
        <button
          type="button"
          onClick={() => { setValue(""); apply(""); }}
          aria-label={t("clearSearch")}
          className="absolute top-1/2 right-1 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-subtle-foreground hover:text-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </form>
  );
}

/**
 * The strip a list's filters live in: search first, then the drop-downs, then how
 * many rows are left. On a phone the drop-downs wait behind one button that says how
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
    <div className="mb-4 flex flex-col gap-2 print:hidden">
      <div className="flex flex-col gap-3 rounded-xl border bg-surface px-3 py-2.5 md:flex-row md:flex-wrap md:items-end md:gap-x-4">
        {pinned}
        {search && <div className="flex"><SearchFilter placeholder={search} /></div>}
        {children && (
          <div className={cn("flex-col gap-3 md:flex md:flex-row md:flex-wrap md:items-end md:gap-x-4", open ? "flex" : "hidden")}>{children}</div>
        )}
        {(clearable || meta || children) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 md:ml-auto md:min-h-9 md:justify-end">
            {children && (
              <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="bg-background md:hidden">
                <SlidersHorizontal /> {on > 0 ? t("filtersOn", { count: on }) : t("filters")}
              </Button>
            )}
            <span className="ml-auto text-xs text-muted-foreground tabular-nums md:order-2 md:ml-0">{meta}</span>
            {clearable && (
              <Button type="button" variant="ghost" size="sm" onClick={() => set(Object.fromEntries([...keys, "q"].map((k) => [k, null])))}>
                <X /> {t("clearFilters")}
              </Button>
            )}
          </div>
        )}
      </div>
      {note && <p role="status" className="px-1 text-xs text-muted-foreground">{note}</p>}
    </div>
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
