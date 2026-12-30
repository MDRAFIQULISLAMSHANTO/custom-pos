import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Slice = {
  key: string;
  label: ReactNode;
  /** Where it sits — a shop name, an account. */
  sub?: ReactNode;
  /** Used for the proportion. Must be in one unit across all slices. */
  value: number;
  amount: ReactNode;
};

/** Five hues, then it wraps. Past five parts a bar stops being readable anyway. */
const FILL = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"] as const;

/**
 * One total split into where it actually sits, as a proportion bar over a
 * legend.
 *
 * The bar answers "is it mostly in the bank or mostly in the drawer?" without
 * reading a single figure; the legend answers "how much, exactly". A list of
 * five amounts alone makes the reader divide in their head to get the first
 * answer, which is the one they wanted.
 */
export function SplitBar({
  id,
  title,
  description,
  total,
  slices,
  /** Each slice's share, already formatted (e.g. "8%"), indexed like `slices`. */
  shares,
  footer,
  actions,
  className,
}: {
  /** Names the card as a region, from its title. */
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  total: ReactNode;
  slices: Slice[];
  shares: string[];
  footer?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  const sum = slices.reduce((a, s) => a + Math.max(s.value, 0), 0);

  return (
    <section id={id} aria-labelledby={id ? `${id}-title` : undefined} className={cn("card-surface @container flex flex-col p-4 md:p-6", className)}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id ? `${id}-title` : undefined} className="text-section-title">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="shrink-0 print:hidden">{actions}</div>}
      </header>

      <p className="money figure-hero mt-2">
        {total}
      </p>

      {sum > 0 && (
        <div aria-hidden className="mt-3 flex h-2 gap-[3px] overflow-hidden">
          {slices.map((s, i) => (
            <span
              key={s.key}
              className={cn("rounded-full", FILL[i % FILL.length])}
              style={{ width: `${Math.max((Math.max(s.value, 0) / sum) * 100, 1)}%` }}
            />
          ))}
        </div>
      )}

      {/* Two columns only when the card itself is wide: inside a third of a
          tablet row the labels would truncate ("Card / …"). */}
      <dl className="mt-4 grid gap-x-6 gap-y-3.5 @md:grid-cols-2">
        {slices.map((s, i) => (
          <div key={s.key} className="flex min-w-0 items-start gap-2.5">
            <span aria-hidden className={cn("mt-0.5 h-9 w-[3px] shrink-0 rounded-full", FILL[i % FILL.length])} />
            <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
              <div className="min-w-0">
                <dt className="text-sm font-display font-medium wrap-break-word">{s.label}</dt>
                {(s.sub || shares[i]) && (
                  <span className="block text-xs wrap-break-word text-muted-foreground">
                    {s.sub}
                    {s.sub && shares[i] ? <span aria-hidden>{" · "}</span> : null}
                    {shares[i]}
                  </span>
                )}
              </div>
              <dd className="money shrink-0 text-sm font-display font-medium">{s.amount}</dd>
            </div>
          </div>
        ))}
      </dl>

      {footer && <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">{footer}</p>}
    </section>
  );
}
