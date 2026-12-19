import { addDaysToDate, businessMonth, daysBetween, todayDhaka } from "./dates";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function param(sp: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `from`/`to` (inclusive Dhaka dates) from the URL; defaults to this month so far. */
export function periodFromParams(sp: Record<string, string | string[] | undefined>, fallback: "month" | "today" | "last30" = "month") {
  const today = todayDhaka();
  const defFrom = fallback === "today" ? today : fallback === "last30" ? addDaysToDate(today, -29) : `${businessMonth()}-01`;
  const from = param(sp, "from");
  const to = param(sp, "to");
  const f = from && DATE.test(from) ? from : defFrom;
  const t = to && DATE.test(to) ? to : today;
  return f <= t ? { from: f, to: t } : { from: t, to: f };
}

export function groupFromParams(sp: Record<string, string | string[] | undefined>): "day" | "month" | "year" {
  const g = param(sp, "group");
  return g === "month" || g === "year" ? g : "day";
}

export function presetRange(preset: "today" | "yesterday" | "last30" | "thisMonth" | "lastMonth" | "thisYear") {
  const today = todayDhaka();
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = addDaysToDate(today, -1);
      return { from: y, to: y };
    }
    case "last30":
      return { from: addDaysToDate(today, -29), to: today };
    case "thisMonth":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "lastMonth": {
      const firstThis = `${today.slice(0, 7)}-01`;
      const lastPrev = addDaysToDate(firstThis, -1);
      return { from: `${lastPrev.slice(0, 7)}-01`, to: lastPrev };
    }
    case "thisYear":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
}

/** The period of the same length that ends the day before `from`, for a fair comparison. */
export function previousPeriod(from: string, to: string) {
  const days = daysBetween(from, to) + 1;
  return { from: addDaysToDate(from, -days), to: addDaysToDate(from, -1), days };
}

type Params = Record<string, string | string[] | undefined>;

/** `from`/`to` for a list that shows everything until a date is chosen. */
export function optionalPeriod(sp: Params): { from: string | null; to: string | null } {
  const date = (key: string) => {
    const v = param(sp, key);
    return v && DATE.test(v) ? v : null;
  };
  const from = date("from");
  const to = date("to");
  return from && to && from > to ? { from: to, to: from } : { from, to };
}

/** What was typed in a list's search box. */
export function searchTerm(sp: Params, key = "q"): string {
  return (param(sp, key) ?? "").trim();
}

/** A drop-down filter: only a value the list offers counts, anything else is "all". */
export function pick(sp: Params, key: string, options: readonly string[]): string | null {
  const v = param(sp, key);
  return v && options.includes(v) ? v : null;
}

/**
 * A search term as a quoted `ilike` value for a PostgREST `or(...)` filter. The quotes
 * keep commas and brackets part of the text, so a term can't add conditions of its own.
 */
export function likeTerm(q: string): string {
  return `"%${q.replace(/["\\%*]/g, "")}%"`;
}
