"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Section } from "@/components/app/card-section";

export type ChartPoint = {
  key: string;
  /** The day, in full, for the table and the readout. */
  label: string;
  /** The day under its bar, short. */
  tick: string;
  /** The figure, formatted. */
  amount: string;
  value: number;
};

/**
 * Sales over the period, one bar per day. The amount stands over the best day, or over the
 * bar under the pointer, the finger or the arrow keys; the table under it has every figure.
 */
export function SalesChart({ id, title, note, actions, hint, points, scale, empty, tableLabel, columns, className }: {
  id: string;
  title: string;
  note: string;
  actions?: ReactNode;
  /** How to read it with a keyboard. */
  hint: string;
  points: ChartPoint[];
  /** The value axis from the top down to zero; the first is the top of the plot. */
  scale: { value: number; label: string }[];
  empty: ReactNode;
  tableLabel: string;
  columns: [string, string];
  className?: string;
}) {
  const last = points.length - 1;
  const best = points.reduce((top, p, i) => (p.value > (points[top]?.value ?? 0) ? i : top), 0);
  const [picked, setPicked] = useState<number | null>(null);
  const active = Math.min(picked ?? best, last);
  const top = scale[0]?.value ?? 1;
  const sold = points.some((p) => p.value > 0);
  // Every bar has a day under it while they fit; past that, every fifth one and the last.
  const ticked = (i: number) => points.length <= 10 || (last - i) % 5 === 0;

  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) setPicked(Math.min(Math.max(active + step, 0), last));
    else if (e.key === "Home") setPicked(0);
    else if (e.key === "End") setPicked(last);
    else return;
    e.preventDefault();
  };

  return (
    <Section className={className}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`${id}-title`} className="text-section-title">{title}</h2>
          <p className="text-sm text-muted-foreground">{note}</p>
        </div>
        {actions}
      </div>
      {!sold ? (
        <p className="flex h-60 items-center justify-center text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div
          role="group"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-hint`}
          tabIndex={0}
          onKeyDown={onKey}
          onPointerLeave={() => setPicked(null)}
          className="mt-4 flex h-60 gap-3 rounded-md outline-offset-4"
        >
          <p id={`${id}-hint`} className="sr-only">{hint}</p>
          <p role="status" className="sr-only">{points[active]?.label} {points[active]?.amount}</p>
          <div aria-hidden className="relative mt-6 mb-7 max-sm:mb-10 w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
            {scale.map((s) => (
              <span key={s.value} className="absolute right-0 -translate-y-1/2 leading-none" style={{ top: `${(1 - s.value / top) * 100}%` }}>{s.label}</span>
            ))}
          </div>
          <div aria-hidden className="relative mt-6 mb-7 max-sm:mb-10 min-w-0 flex-1">
            {scale.map((s) => (
              <span key={s.value} className={cn("absolute inset-x-0 border-t", s.value === 0 && "border-line-strong")} style={{ top: `${(1 - s.value / top) * 100}%` }} />
            ))}
            <ol className="absolute inset-0 flex gap-[2px]">
              {points.map((p, i) => {
                const height = (p.value / top) * 100;
                // The amount over an edge bar leans inwards, or it would run out of the card.
                const lean = i < points.length * 0.15 ? "left-0" : i > points.length * 0.85 - 1 ? "right-0" : "left-1/2 -translate-x-1/2";
                return (
                  <li key={p.key} className="relative min-w-0 flex-1 cursor-pointer" onPointerEnter={() => setPicked(i)} onClick={() => setPicked(i)}>
                    <span
                      className={cn("absolute bottom-0 left-1/2 w-2/3 max-w-6 -translate-x-1/2 rounded-t-[4px] bg-primary transition-opacity", picked !== null && i !== active && "opacity-50")}
                      style={{ height: p.value > 0 ? `max(2px, ${height}%)` : 0 }}
                    />
                    {i === active && (
                      <span className={cn("money absolute z-10 pb-1 font-display text-xs font-semibold", lean)} style={{ bottom: `${height}%` }}>{p.amount}</span>
                    )}
                    {ticked(i) && (
                      <span className={cn("absolute top-full left-1/2 -translate-x-1/2 pt-2 text-xs leading-none whitespace-nowrap text-muted-foreground",
                        // On a phone the weekday stands over the day, and the label next to the last one makes room for it.
                        points.length <= 10 ? "max-sm:w-full max-sm:text-center max-sm:whitespace-normal" : last - i === 5 && "max-sm:hidden",
                        points.length > 10 && i === last && "right-0 left-auto translate-x-0")}>{p.tick}</span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
      <details className="mt-4">
        <summary className="w-fit cursor-pointer font-display text-sm font-medium">{tableLabel}</summary>
        <table className="list-table mt-3 w-full text-sm">
          <thead>
            <tr><th scope="col" className="py-2 text-left">{columns[0]}</th><th scope="col" className="py-2 text-right">{columns[1]}</th></tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.key} className="border-t"><td className="py-2">{p.label}</td><td className="money py-2 text-right">{p.amount}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </Section>
  );
}
