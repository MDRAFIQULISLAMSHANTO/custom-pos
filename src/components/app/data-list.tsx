import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type Column<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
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
          const content = (
            <div className="flex min-h-[54px] items-center gap-3 px-4 py-2.5">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-[13px] font-medium">{m.title}</span>
                {m.subtitle && <span className="truncate text-xs text-muted-foreground">{m.subtitle}</span>}
              </div>
              {(m.right || m.rightSub) && (
                <div className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                  {m.right && <span className="text-[13px] font-semibold">{m.right}</span>}
                  {m.rightSub && <span className="text-xs text-muted-foreground">{m.rightSub}</span>}
                </div>
              )}
              {link && <ChevronRight className="size-4 shrink-0 text-subtle-foreground" aria-hidden />}
            </div>
          );
          return <li key={rowKey(row)}>{link ? <Link href={link} className="block active:bg-muted">{content}</Link> : content}</li>;
        })}
        {footer && <li className="bg-surface px-4 py-3 text-[13px] font-medium">{footer}</li>}
      </ul>
      <div className="hidden overflow-x-auto md:block print:block">
        <table className="w-full text-[13px]">
          <thead className="bg-surface">
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={cn(
                    "meta-label border-b px-4 py-2.5 whitespace-nowrap",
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
                <tr key={rowKey(row)} className="transition-colors duration-100 hover:bg-surface">
                  {columns.map((c, i) => (
                    <td key={c.key} className={cn("h-11 px-4 align-middle", c.align === "right" && "money text-right", c.className)}>
                      {link && i === 0 ? <Link href={link} className="font-medium hover:underline">{c.cell(row)}</Link> : c.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {footer && (
            <tfoot className="border-t bg-surface font-semibold">
              <tr><td colSpan={columns.length} className="px-4 py-3">{footer}</td></tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
