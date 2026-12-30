import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Under the cell and outside the row's link: for a control of its own, such as a phone number. */
  below?: (row: T) => ReactNode;
  align?: "left" | "right";
  className?: string;
};

export type MobileRow = { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; rightSub?: ReactNode };

/**
 * Lists on phones (title, meta line, right-aligned amount), tables from 768px (DESIGN.md §5).
 * Server-safe: no hooks.
 */
export function DataList<T>({
  rows,
  columns,
  rowKey,
  mobile,
  href,
  empty,
  footer,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  mobile: (row: T) => MobileRow;
  href?: (row: T) => string | undefined;
  empty?: ReactNode;
  footer?: ReactNode;
}) {
  if (!rows.length && empty) return <>{empty}</>;
  return (
    <div className="card-surface overflow-hidden">
      <ul className="divide-y md:hidden print:hidden">
        {rows.map((row) => {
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
                    <Link href={link} className="font-display text-sm font-medium wrap-anywhere after:absolute after:inset-0">{m.title}</Link>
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
      <div className="hidden overflow-x-auto md:block print:block">
        <table className="w-full text-sm">
          <thead className="bg-surface">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={cn(
                    "px-2.5 py-3 2xl:px-3 font-display first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6 2xl:whitespace-nowrap text-sm leading-[18px] font-medium text-muted-foreground",
                    c.align === "right" ? "text-right" : "text-left",
                    c.className,
                  )}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => {
              const link = href?.(row);
              return (
                <tr key={rowKey(row)} className="transition-colors duration-100 hover:bg-muted">
                  {columns.map((c, i) => (
                    <td key={c.key} className={cn("h-12 px-2.5 py-2 2xl:px-3 first:pl-4 last:pr-4 md:first:pl-6 md:last:pr-6 align-middle", c.align === "right" && "money text-right", c.className)}>
                      {link && i === 0 ? <Link href={link} className="font-display font-medium underline decoration-line-strong underline-offset-4 hover:decoration-foreground">{c.cell(row)}</Link> : c.cell(row)}
                      {c.below?.(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {footer && (
            <tfoot className="border-t bg-surface font-semibold">
              <tr><td colSpan={columns.length} className="px-4 py-3 md:px-6">{footer}</td></tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
