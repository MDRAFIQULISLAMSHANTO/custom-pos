import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type BreakdownRow = {
  key: string;
  label: ReactNode;
  value: ReactNode;
  /** Colours the amount only. The label stays plain, so the row still reads as a row. */
  tone?: "danger" | "warning";
};

/**
 * A set of figures that are parts of one total — ageing buckets, a cash
 * position, a profit stack.
 *
 * Five of these as five stat cards is what the reports screen used to do, and
 * it was wrong twice over: the parts looked as important as the whole, and a
 * seven-figure amount at stat size clipped its own card. As label-left,
 * amount-right rows under one heading total, the figures line up on their
 * decimal, nothing can overflow, and the comparison the reader wants to make
 * is the one the layout makes easy.
 */
export function Breakdown({
  title,
  totalLabel,
  total,
  rows,
  chip,
  footer,
  className,
}: {
  title: ReactNode;
  /** The caption above the headline figure, e.g. "Outstanding". */
  totalLabel?: ReactNode;
  total?: ReactNode;
  rows: BreakdownRow[];
  /** A single pill under the rows for the one thing worth acting on. */
  chip?: { label: ReactNode; tone: "danger" | "warning" | "success" };
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("card-surface flex flex-col p-4 md:p-5", className)}>
      <header className="flex items-start justify-between gap-4">
        <h2 className="text-section-title">{title}</h2>
        {total !== undefined && (
          <div className="flex min-w-0 flex-col items-end text-right">
            {totalLabel && <span className="field-label truncate">{totalLabel}</span>}
            <span className="money figure-default">
              {total}
            </span>
          </div>
        )}
      </header>

      <dl className="mt-3 flex flex-col">
        {rows.map((r) => (
          <div key={r.key} className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
            <dt className="min-w-0 truncate text-muted-foreground">{r.label}</dt>
            <dd
              className={cn(
                "money shrink-0 font-semibold",
                r.tone === "danger" && "text-danger-text",
                r.tone === "warning" && "text-warning-text",
              )}
            >
              {r.value}
            </dd>
          </div>
        ))}
      </dl>

      {chip && (
        <div className="mt-2 flex justify-end">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
              chip.tone === "danger" && "bg-danger-soft text-danger-text",
              chip.tone === "warning" && "bg-warning-soft text-warning-text",
              chip.tone === "success" && "bg-success-soft text-success-text",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                chip.tone === "danger" && "bg-danger",
                chip.tone === "warning" && "bg-warning",
                chip.tone === "success" && "bg-success",
              )}
            />
            {chip.label}
          </span>
        </div>
      )}

      {footer && <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3 text-sm">{footer}</div>}
    </section>
  );
}
