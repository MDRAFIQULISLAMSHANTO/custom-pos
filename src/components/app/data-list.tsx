import type { ReactNode } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUpIcon, Unfold } from "@/components/icons";
import { cn } from "@/lib/utils";
import { PAGE_SIZE, pageOf, pageWindow, sortRows, withParam, type RawParams, type SortValue } from "@/lib/list-view";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Under the cell and outside the row's link: for a control of its own, such as a phone number. */
  below?: (row: T) => ReactNode;
  /** What the column sorts by; its heading becomes a link. Needs `sp`. */
  sort?: (row: T) => SortValue;
  align?: "left" | "right";
  className?: string;
};

export type MobileRow = { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; rightSub?: ReactNode };

/**
 * Lists on phones (title, meta line, right-aligned amount), tables from 768px (DESIGN.md §6).
 * Given the page's search params it also sorts and shows 25 rows at a time. Server component.
 */
export async function DataList<T>({
  rows: all,
  columns,
  rowKey,
  mobile,
  href,
  empty,
  footer,
  sp,
  printAll,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  mobile: (row: T) => MobileRow;
  href?: (row: T) => string | undefined;
  empty?: ReactNode;
  footer?: ReactNode;
  /** The page's search params: turns on sorting and pages. */
  sp?: RawParams;
  /** Put the rows of every page on paper, not only the page on screen. */
  printAll?: boolean;
}) {
  if (!all.length && empty) return <>{empty}</>;
  const t = await getTranslations("common");
  const { rows, active, descending } = sp ? sortRows(all, columns, sp) : { rows: all, active: null, descending: false };
  const { page, pages, start, end } = sp ? pageOf(rows.length, sp) : { page: 1, pages: 1, start: 0, end: rows.length };
  const drawn = printAll ? rows : rows.slice(start, end);
  const offPage = (i: number) => Boolean(printAll) && (i < start || i >= end);
  return (
    <div className="card-surface overflow-hidden">
      <ul className="divide-y md:hidden print:hidden">
        {drawn.map((row, i) => {
          if (offPage(i)) return null;
          const m = mobile(row);
          const link = href?.(row);
          // The whole row opens the record, but the link is only the title, stretched
          // over the row: a phone number or a button on the right stays its own
          // control (a link inside a link is invalid and breaks hydration).
          // Text wraps. A phone has no hover to show what an ellipsis hid.
          return (
            <li key={rowKey(row)} className={cn("relative", link && "active:bg-muted")}>
              <div className="flex min-h-[54px] items-center gap-3 px-4 py-2.5">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  {link ? (
                    <Link href={link} scroll={!link.startsWith("?")} className="font-display text-sm font-medium wrap-anywhere after:absolute after:inset-0">{m.title}</Link>
                  ) : (
                    <span className="font-display text-sm font-medium wrap-anywhere">{m.title}</span>
                  )}
                  {m.subtitle && <span className="text-xs text-muted-foreground wrap-anywhere">{m.subtitle}</span>}
                </div>
                {(m.right || m.rightSub) && (
                  <div className="flex max-w-[55%] shrink-0 flex-col items-end gap-0.5 text-right">
                    {m.right && <span className="font-display text-sm font-medium">{m.right}</span>}
                    {m.rightSub && <span className="text-xs text-muted-foreground [&_a]:relative [&_a]:z-10 [&_button]:z-10">{m.rightSub}</span>}
                  </div>
                )}
                {link && <ChevronRight className="size-4 shrink-0 text-subtle-foreground" aria-hidden />}
              </div>
            </li>
          );
        })}
        {footer && <li className="bg-surface px-4 py-3 text-sm font-medium">{footer}</li>}
      </ul>
      <div className="list-table hidden overflow-x-auto px-6 pt-6 pb-3 md:block print:block print:p-0">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {columns.map((c) => {
                const on = active === c.key;
                const Arrow = !on ? Unfold : descending ? ChevronDown : ChevronUpIcon;
                return (
                  <th
                    key={c.key}
                    aria-sort={on ? (descending ? "descending" : "ascending") : undefined}
                    className={cn(
                      "bg-surface px-2 py-3 font-display text-sm leading-[18px] font-medium text-muted-foreground first:rounded-l-lg first:pl-4 last:rounded-r-lg last:pr-4 xl:px-3",
                      c.align === "right" ? "text-right" : "text-left",
                      c.className,
                    )}
                  >
                    {sp && c.sort ? (
                      <Link
                        href={withParam(sp, { sort: on && !descending ? `-${c.key}` : c.key, page: null })}
                        scroll={false}
                        replace
                        className={cn("inline-flex items-center gap-1 hover:text-foreground", on && "text-foreground")}
                      >
                        {c.header} <Arrow className={cn("size-3.5 shrink-0 print:hidden", !on && "opacity-60")} aria-hidden />
                      </Link>
                    ) : c.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y">
            {drawn.map((row, i) => {
              const link = href?.(row);
              return (
                <tr key={rowKey(row)} className={cn("transition-colors duration-100 hover:bg-muted", offPage(i) && "hidden print:table-row")}>
                  {columns.map((c, n) => (
                    <td key={c.key} className={cn("h-13 px-2 py-2.5 align-middle first:pl-4 last:pr-4 xl:px-3", c.align === "right" && "money text-right", c.className)}>
                      {link && n === 0 ? <Link href={link} scroll={!link.startsWith("?")} className="font-display font-medium underline decoration-line-strong underline-offset-4 hover:decoration-foreground">{c.cell(row)}</Link> : c.cell(row)}
                      {c.below?.(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {footer && (
            <tfoot className="border-t font-semibold">
              <tr><td colSpan={columns.length} className="px-4 py-3">{footer}</td></tr>
            </tfoot>
          )}
        </table>
      </div>
      {sp && pages > 1 && (
        <nav aria-label={t("pages")} className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 md:mx-6 md:px-0 md:py-4 print:hidden">
          <span className="text-sm text-muted-foreground tabular-nums">{t("pageRange", { from: start + 1, to: end, total: rows.length })}</span>
          <div className="flex items-center gap-1">
            <PageLink sp={sp} page={page > 1 ? page - 1 : null} label={t("previousPage")}><ChevronLeft className="size-5" aria-hidden /></PageLink>
            {pageWindow(page, pages).map((p, i) => p === null
              ? <span key={`gap-${i}`} className="w-6 text-center text-muted-foreground" aria-hidden>…</span>
              : <PageLink key={p} sp={sp} page={p} current={p === page} label={t("pageNumber", { page: p })}>{p}</PageLink>)}
            <PageLink sp={sp} page={page < pages ? page + 1 : null} label={t("nextPage")}><ChevronRight className="size-5" aria-hidden /></PageLink>
          </div>
        </nav>
      )}
    </div>
  );
}

function PageLink({ sp, page, current, label, children }: { sp: RawParams; page: number | null; current?: boolean; label: string; children: ReactNode }) {
  const look = "flex size-10 items-center justify-center rounded-full font-display text-sm font-medium tabular-nums";
  if (page === null) return <span aria-hidden className={cn(look, "opacity-40")}>{children}</span>;
  return (
    <Link href={withParam(sp, { page: page === 1 ? null : String(page) })} aria-label={label} aria-current={current ? "page" : undefined}
      className={cn(look, "transition-colors hover:bg-muted", current && "bg-band")}>
      {children}
    </Link>
  );
}

export { PAGE_SIZE };
