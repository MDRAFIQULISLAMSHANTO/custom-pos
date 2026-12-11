import type { ReactNode } from "react";
import { DeltaChip, type Delta } from "./stat-card";
import { TrendBars, type TrendBar } from "./trend-bars";
import { cn } from "@/lib/utils";

export type FooterStat = { key: string; label: ReactNode; value: ReactNode; hint?: ReactNode; delta?: Delta };

/**
 * The one card a day starts on: today's figure, where it sits against the last
 * month of days, and the two or three numbers read in the same breath.
 *
 * It replaced a hero stat card that was a number in the corner of a wide empty
 * rectangle. The emptiness was the tell — the card was sized for a chart it
 * never had, so the screen looked unfinished rather than spacious.
 */
export function HeroTrend({
  label,
  value,
  delta,
  hint,
  asideLabel,
  asideValue,
  asideHint,
  bars,
  topLabel,
  axisLabels,
  chartLabel,
  stats,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  delta?: Delta;
  hint?: ReactNode;
  /** The period behind the day, e.g. "Last 30 days". */
  asideLabel?: ReactNode;
  asideValue?: ReactNode;
  asideHint?: ReactNode;
  bars: TrendBar[];
  topLabel: string;
  axisLabels: string[];
  chartLabel: string;
  /** Up to three figures along the foot, divided like a ledger. */
  stats?: FooterStat[];
  className?: string;
}) {
  return (
    <section className={cn("card-surface flex flex-col overflow-hidden", className)}>
      <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <span className="field-label">{label}</span>
            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="money figure-hero">
                {value}
              </span>
              {delta && <DeltaChip {...delta} />}
            </span>
            {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
          </div>
          {asideValue !== undefined && (
            <div className="flex min-w-0 flex-col items-start text-left sm:items-end sm:text-right">
              {asideLabel && <span className="field-label">{asideLabel}</span>}
              <span className="money figure-default">{asideValue}</span>
              {asideHint && <span className="text-xs text-muted-foreground">{asideHint}</span>}
            </div>
          )}
        </div>
        <TrendBars fill bars={bars} topLabel={topLabel} axisLabels={axisLabels} ariaLabel={chartLabel} />
      </div>

      {/* Three columns at 360px truncated every label to "Payments r…". On a
          phone they are rows instead: the label gets the width it needs and the
          figure stays on the right, where the eye already is. */}
      {stats && stats.length > 0 && (
        <dl className="grid divide-y border-t sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {stats.map((s) => (
            <div
              key={s.key}
              className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-4 py-3 sm:flex-col sm:items-start sm:justify-start sm:px-3 md:px-5 md:py-4"
            >
              <dt className="field-label min-w-0 truncate">{s.label}</dt>
              <dd className="flex flex-wrap items-baseline gap-x-2">
                <span className="money figure-compact">
                  {s.value}
                </span>
                {s.delta && <DeltaChip {...s.delta} />}
              </dd>
              {s.hint && <span className="w-full truncate text-xs text-muted-foreground">{s.hint}</span>}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
