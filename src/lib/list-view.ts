/** Sorting and pages of a list, held in the address bar so a link or the back button keeps them. */
export type RawParams = Record<string, string | string[] | undefined>;
export type SortValue = string | number | null | undefined;

export const PAGE_SIZE = 25;

const one = (sp: RawParams, key: string) => {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
};

/** `?…` with some params changed; `null` takes one away. */
export function withParam(sp: RawParams, changes: Record<string, string | null>): string {
  const next = new URLSearchParams();
  for (const key of Object.keys(sp)) {
    const v = one(sp, key);
    if (v && !(key in changes)) next.set(key, v);
  }
  for (const [key, v] of Object.entries(changes)) if (v) next.set(key, v);
  return `?${next.toString()}`;
}

/** `sort=key` ascending, `sort=-key` descending. Empty values go last either way. */
export function sortRows<T>(rows: T[], columns: { key: string; sort?: (row: T) => SortValue }[], sp: RawParams) {
  const asked = one(sp, "sort") ?? "";
  const descending = asked.startsWith("-");
  const key = descending ? asked.slice(1) : asked;
  const by = columns.find((c) => c.key === key)?.sort;
  if (!by) return { rows, active: null, descending: false };
  const empty = (v: SortValue) => v === null || v === undefined || v === "";
  const sorted = rows
    .map((row) => ({ row, v: by(row) }))
    .sort((a, b) => {
      if (empty(a.v) || empty(b.v)) return Number(empty(a.v)) - Number(empty(b.v));
      const d = typeof a.v === "number" && typeof b.v === "number"
        ? a.v - b.v
        : String(a.v).localeCompare(String(b.v), "en", { numeric: true, sensitivity: "base" });
      return descending ? -d : d;
    })
    .map((x) => x.row);
  return { rows: sorted, active: key, descending };
}

export function pageOf(total: number, sp: RawParams, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(total / size));
  const asked = Number.parseInt(one(sp, "page") ?? "1", 10);
  const page = Number.isFinite(asked) ? Math.min(Math.max(1, asked), pages) : 1;
  return { page, pages, start: (page - 1) * size, end: Math.min(page * size, total) };
}

/** The page numbers to show: first, last and the ones around this page; `null` is a gap. */
export function pageWindow(page: number, pages: number): (number | null)[] {
  const near = [1, page - 1, page, page + 1, pages].filter((p) => p >= 1 && p <= pages);
  const out: (number | null)[] = [];
  for (const p of [...new Set(near)].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (typeof last === "number" && p - last > 1) out.push(p - last === 2 ? last + 1 : null);
    out.push(p);
  }
  return out;
}
