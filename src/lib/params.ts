import { addDaysToDate, businessMonth, todayDhaka } from "./dates";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function param(sp: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `from`/`to` (inclusive Dhaka dates) from the URL; defaults to this month so far. */
export function periodFromParams(sp: Record<string, string | string[] | undefined>, fallback: "month" | "today" = "month") {
  const today = todayDhaka();
  const defFrom = fallback === "today" ? today : `${businessMonth()}-01`;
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

export function presetRange(preset: "today" | "yesterday" | "thisMonth" | "lastMonth" | "thisYear") {
  const today = todayDhaka();
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = addDaysToDate(today, -1);
      return { from: y, to: y };
    }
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
