/**
 * Reporting days, months and years are Asia/Dhaka (CLAUDE.md rule 6).
 * Bangladesh has had no daylight saving since 2009, so the offset is a fixed +06:00.
 */
export const DHAKA_TZ = "Asia/Dhaka";
const DHAKA_OFFSET = "+06:00";

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: DHAKA_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export type DateRange = { from: Date; to: Date };

/** The Dhaka business date (`YYYY-MM-DD`) of an instant. */
export function businessDate(at: Date = new Date()): string {
  return dateFormatter.format(at);
}

export function todayDhaka(): string {
  return businessDate(new Date());
}

/** The Dhaka month (`YYYY-MM`) of an instant. */
export function businessMonth(at: Date = new Date()): string {
  return businessDate(at).slice(0, 7);
}

function startOf(date: string): Date {
  return new Date(`${date}T00:00:00${DHAKA_OFFSET}`);
}

/** Half-open range `[from, to)` covering one Dhaka day. */
export function dayRange(date: string): DateRange {
  return { from: startOf(date), to: startOf(addDaysToDate(date, 1)) };
}

/** Half-open range covering a Dhaka month (`YYYY-MM`). */
export function monthRange(month: string): DateRange {
  const first = `${month}-01`;
  return { from: startOf(first), to: startOf(addMonthsToDate(first, 1)) };
}

export function yearRange(year: number): DateRange {
  return { from: startOf(`${year}-01-01`), to: startOf(`${year + 1}-01-01`) };
}

/** Inclusive date span `from`..`to` (both `YYYY-MM-DD`) as a half-open range. */
export function spanRange(from: string, to: string): DateRange {
  return { from: startOf(from), to: startOf(addDaysToDate(to, 1)) };
}

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) throw new Error(`Not a date: ${date}`);
  return [y, m, d];
}

function fmt(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function addDaysToDate(date: string, days: number): string {
  const [y, m, d] = parts(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * Whole days from one business date to another, both Dhaka. Used to count a
 * subscription pause: a pause begun on Monday and lifted on Wednesday is two
 * days, and one lifted the same day is none.
 */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

/** Calendar months; clamps to the month's last day (31 Jan + 1 → 28 Feb). */
export function addMonthsToDate(date: string, months: number): string {
  const [y, m, d] = parts(date);
  const index = y * 12 + (m - 1) + months;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return fmt(ny, nm, Math.min(d, lastDay));
}

const MONTHS: Record<string, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  bn: ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"],
};

// Short forms for under a chart's bars, where seven have to fit on a phone.
const TICKS: Record<string, { days: string[]; months: string[] }> = {
  en: { days: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], months: MONTHS.en ?? [] },
  bn: {
    days: ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"],
    months: ["জানু", "ফেব্রু", "মার্চ", "এপ্রি", "মে", "জুন", "জুলা", "আগ", "সেপ্টে", "অক্টো", "নভে", "ডিসে"],
  },
};

const clockFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: DHAKA_TZ, hour: "numeric", minute: "2-digit", hour12: true });

/**
 * Dates as people read them: "1 Jan 2027", or "1 জানুয়ারি 2027" in Bangla. Digits stay
 * English in both, like every amount in the app.
 */
export function datesFor(locale: string) {
  const months = (locale.startsWith("bn") ? MONTHS.bn : MONTHS.en) ?? [];
  const dateOf = (value: string | Date) =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : businessDate(typeof value === "string" ? new Date(value) : value);
  const formatDate = (value: string | Date) => {
    const [y, m, d] = parts(dateOf(value));
    return `${d} ${months[m - 1]} ${y}`;
  };
  return {
    formatDate,
    /** For a list or a chart, where the year is plain from the rest: "25 Dec". The year shows when it is not this one. */
    formatDay: (value: string | Date) => {
      const [y, m, d] = parts(dateOf(value));
      return String(y) === todayDhaka().slice(0, 4) ? `${d} ${months[m - 1]}` : `${d} ${months[m - 1]} ${y}`;
    },
    /** Under a chart bar: "Tue 22" while every bar has a label, "22 Dec" when only some do. Never the year. */
    formatTick: (date: string, bars: number) => {
      const [y, m, d] = parts(date);
      const names = locale.startsWith("bn") ? TICKS.bn : TICKS.en;
      return bars <= 10 ? `${names?.days[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}` : `${d} ${names?.months[m - 1]}`;
    },
    formatDateTime: (value: string | Date) => `${formatDate(value)}, ${clockFormatter.format(typeof value === "string" ? new Date(value) : value)}`,
    formatTime: (value: string | Date) => clockFormatter.format(typeof value === "string" ? new Date(value) : value),
    /** A `YYYY-MM` month key, e.g. "Dec 2026". */
    formatMonth: (month: string) => {
      const [y, m] = parts(`${month}-01`);
      return `${months[m - 1]} ${y}`;
    },
  };
}

export const { formatDate, formatDateTime, formatMonth } = datesFor("en");

const hourFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: DHAKA_TZ,
  hour: "2-digit",
  hour12: false,
});

/** Hour of the Dhaka day, 0–23. Used only to pick a greeting. */
export function hourDhaka(at: Date = new Date()): number {
  return Number(hourFormatter.format(at));
}
