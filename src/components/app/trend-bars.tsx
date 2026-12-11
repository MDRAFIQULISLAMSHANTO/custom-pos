import { cn } from "@/lib/utils";

export type TrendBar = {
  key: string;
  /** Shown on hover and read out to assistive tech, already formatted. */
  title: string;
  value: number;
};

/**
 * The next round number at or above `value`, for an axis ceiling. A scale
 * topped by the tallest bar's own exact amount reads as a data point, not as a
 * scale, and tells the reader nothing they cannot already see.
 */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((m) => value <= m * magnitude) ?? 10;
  return step * magnitude;
}

/**
 * A day-by-day column chart, drawn with plain elements so it renders on the
 * server and costs no client JavaScript.
 *
 * A column of figures makes the reader do the trend in their head. Thirty bars
 * answer "is today normal?" before a single number is read, which is the whole
 * reason the period total is on the screen at all. The last bar is the one the
 * reader came for, so it carries the only colour.
 */
export function TrendBars({
  bars,
  topLabel,
  axisLabels,
  ariaLabel,
  fill,
  className,
}: {
  bars: TrendBar[];
  /** The scale's ceiling, already formatted (e.g. "৳50K"). */
  topLabel: string;
  /** Up to three captions spread under the bars: start, middle, end. */
  axisLabels: string[];
  ariaLabel: string;
  /** Grow into the height available instead of taking a fixed one. */
  fill?: boolean;
  className?: string;
}) {
  if (!bars.length) return null;
  const max = niceMax(Math.max(...bars.map((b) => b.value), 1));
  const last = bars.length - 1;

  return (
    <figure
      className={cn("flex min-w-0 flex-col", fill && "min-h-0 flex-1", className)}
      role="img"
      aria-label={ariaLabel}
    >
      <div className={cn("flex min-w-0 gap-3", fill && "min-h-0 flex-1")}>
        {/* The scale is two labels, not a ruled grid: gridlines behind thirty
            bars are more ink than the data. */}
        <div className="flex w-11 shrink-0 flex-col justify-between py-0.5 text-right text-[11px] text-subtle-foreground tabular-nums">
          <span>{topLabel}</span>
          <span>{"৳0"}</span>
        </div>
        <div className={cn("flex min-w-0 flex-1 flex-col", fill && "min-h-0")}>
          <ol className={cn("relative flex items-end gap-[2px] md:gap-1", fill ? "min-h-24 flex-1" : "h-28 md:h-36")}>
            {/* Halfway mark, so a bar can be read against the scale without
                counting pixels from the baseline. */}
            <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
            {bars.map((b, i) => (
              <li key={b.key} className="relative flex h-full min-w-0 flex-1 items-end" title={b.title}>
                <span
                  className={cn("w-full rounded-t-[2px]", i === last ? "bg-success" : "bg-band")}
                  // A zero day still shows a sliver, so a gap in the row reads
                  // as "nothing sold" rather than as a rendering fault.
                  style={{ height: `${Math.max((b.value / max) * 100, 2)}%` }}
                />
              </li>
            ))}
          </ol>
          <div className="mt-1.5 flex justify-between text-[11px] text-subtle-foreground">
            {axisLabels.map((l, i) => (
              <span key={i} className={cn(i === 1 && "hidden sm:inline")}>
                {l}
              </span>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
