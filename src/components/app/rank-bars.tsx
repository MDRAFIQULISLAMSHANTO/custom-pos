import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "@/components/icons";
import { Section } from "@/components/app/card-section";

export type RankRow = {
  key: string;
  label: ReactNode;
  /** A second line: type, quantity, share. */
  sub?: ReactNode;
  /** Used for the bar length; one unit across all rows. */
  value: number;
  /** The figure printed beside the bar, already formatted. */
  amount: ReactNode;
  href?: string;
};

/**
 * Who sells most, what sells most: one ranked list with a bar under each row.
 *
 * One series, so one hue, and every row carries its own figure, so the bar is
 * there for the shape of the ranking, never as the only way to read it. A row
 * is a link to the screen behind it.
 */
export function RankBars({
  id,
  title,
  description,
  rows,
  empty,
  limit = 6,
  actions,
  className,
}: {
  /** Names the card as a region, from its title. */
  id: string;
  title: ReactNode;
  description?: ReactNode;
  rows: RankRow[];
  empty: ReactNode;
  limit?: number;
  actions?: ReactNode;
  className?: string;
}) {
  const shown = rows.slice(0, limit);
  const max = Math.max(...shown.map((r) => r.value), 1);
  return (
    <Section id={id} title={title} actions={actions} className={className} bodyClassName="p-0">
      {description && <p className="px-4 pt-3 text-xs text-muted-foreground md:px-6">{description}</p>}
      {shown.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground md:px-6">{empty}</p>
      ) : (
        <ol className="flex flex-col py-1.5">
          {shown.map((r) => {
            const body = (
              <>
                <span className="flex min-w-0 items-baseline justify-between gap-3">
                  <span className="min-w-0 text-sm font-medium wrap-break-word">{r.label}</span>
                  <span className="money shrink-0 text-sm font-display font-medium">{r.amount}</span>
                </span>
                {r.sub && <span className="block text-xs wrap-break-word text-muted-foreground">{r.sub}</span>}
                <span aria-hidden className="mt-1.5 block h-1.5 w-full rounded-full bg-band">
                  <span
                    className="block h-full rounded-full bg-primary"
                    // A zero still shows a sliver: an empty track reads as broken.
                    style={{ width: `${Math.max((Math.max(r.value, 0) / max) * 100, 1.5)}%` }}
                  />
                </span>
              </>
            );
            return (
              <li key={r.key}>
                {r.href ? (
                  <Link href={r.href} className="group flex items-center gap-2 px-4 py-2 hover:bg-muted md:px-6">
                    <span className="min-w-0 flex-1">{body}</span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-subtle-foreground group-hover:text-foreground" />
                  </Link>
                ) : (
                  <div className="px-4 py-2 md:px-6">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}
