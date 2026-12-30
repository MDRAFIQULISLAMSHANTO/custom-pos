"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Section } from "@/components/app/card-section";
import { niceMax } from "@/components/app/trend-bars";

export type ChartPoint = {
  key: string;
  /** The day or month, formatted. */
  label: string;
  /** The figure, formatted. */
  amount: string;
  value: number;
};

/**
 * Sales over the period, one bar per day (or month), with a readout of the bar
 * under the pointer or keyboard focus.
 *
 * One series and one axis. The readout sits above the plot rather than in a
 * floating tooltip, so it never covers the bars and a phone, which has no
 * hover, still gets it by tapping. The chart is one tab stop; the arrow keys
 * walk the bars. A hidden table carries every figure for screen readers.
 */
export function SalesChart({
  id,
  title,
  total,
  hint,
  points,
  topLabel,
  axisLabels,
  empty,
  columns,
  className,
}: {
  id: string;
  title: string;
  /** The period total, formatted, shown beside the title. */
  total?: ReactNode;
  /** How to read it with a keyboard. */
  hint: string;
  points: ChartPoint[];
  topLabel: string;
  axisLabels: string[];
  empty: ReactNode;
  /** Headers of the hidden table: [period, amount]. */
  columns: [string, string];
  className?: string;
}) {
  const last = points.length - 1;
  const [active, setActive] = useState(last);
  const at = points[Math.min(Math.max(active, 0), last)];
  const max = Math.max(...points.map((p) => p.value), 1);
  const ceiling = niceMax(max);

  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) setActive((i) => Math.min(Math.max(i + step, 0), last));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else return;
    e.preventDefault();
  };

  return (
    <Section id={id} title={title} actions={total} className={cn("flex flex-col", className)} bodyClassName="flex min-h-0 flex-1 flex-col">
      {points.length === 0 || !at ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div
          role="group"
          aria-label={title}
          aria-describedby={`${id}-hint`}
          tabIndex={0}
          onKeyDown={onKey}
          onPointerLeave={() => setActive(last)}
          className="flex min-h-0 flex-1 flex-col gap-2 rounded-md outline-offset-4"
        >
          <p id={`${id}-hint`} className="sr-only">{hint}</p>
          <p role="status" aria-live="polite" className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{at.label}</span>
            <span className="money font-display font-medium">{at.amount}</span>
          </p>
          <div className="flex min-h-0 flex-1 gap-3">
            <div aria-hidden className="flex w-11 shrink-0 flex-col justify-between pt-0.5 pb-6 text-right text-xs text-subtle-foreground tabular-nums">
              <span>{topLabel}</span>
              <span>{"৳0"}</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              {/* Grows into the card's height beside the attention panel; never shorter than 10rem. */}
              <ol aria-hidden className="relative flex min-h-40 flex-1 items-end gap-[2px] md:gap-1">
                <span className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
                {points.map((p, i) => (
                  <li
                    key={p.key}
                    className="relative flex h-full min-w-0 flex-1 cursor-pointer items-end"
                    onPointerEnter={() => setActive(i)}
                    onClick={() => setActive(i)}
                  >
                    <span
                      className={cn("mx-auto w-full max-w-8 rounded-t-[4px] transition-colors", i === active ? "bg-chart-1" : "bg-primary")}
                      style={{ height: `${Math.max((p.value / ceiling) * 100, 1.5)}%` }}
                    />
                  </li>
                ))}
              </ol>
              <div aria-hidden className="mt-1.5 flex justify-between text-xs text-subtle-foreground">
                {axisLabels.map((l, i) => (
                  <span key={i} className={cn(i === 1 && "hidden sm:inline")}>{l}</span>
                ))}
              </div>
            </div>
          </div>
          <table className="sr-only">
            <thead>
              <tr><th scope="col">{columns[0]}</th><th scope="col">{columns[1]}</th></tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.key}><td>{p.label}</td><td>{p.amount}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

