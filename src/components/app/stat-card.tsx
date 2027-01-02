import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus, type Icon as IconType } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * A figure is only news next to the one before it, so a card can carry the
 * change against its comparison period. `goodWhen` has to be given per card:
 * sales rising is good, dues rising is not.
 */
export type Delta = { pct: number; goodWhen?: "up" | "down" };

export function DeltaChip({ pct, goodWhen = "up" }: Delta) {
  const flat = Math.abs(pct) < 0.5;
  const up = pct > 0;
  const good = flat ? null : up ? goodWhen === "up" : goodWhen === "down";
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 font-display text-xs font-medium tabular-nums",
        good === null && "bg-muted text-muted-foreground",
        good === true && "bg-success-soft text-success-text",
        good === false && "bg-danger-soft text-danger-text",
      )}
    >
      <Icon className="size-3" aria-hidden />
      {Math.abs(Math.round(pct))}%
    </span>
  );
}

/** Figures step down in three sizes, so a grid can say which one it is about. */
const VALUE = {
  compact: "figure-compact",
  default: "figure-default",
  hero: "figure-hero",
} as const;

export function StatCard({
  label,
  icon: Icon,
  value,
  hint,
  href,
  tone,
  delta,
  size = "default",
}: {
  label: ReactNode;
  icon?: IconType;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  tone?: "warning" | "danger" | "success";
  delta?: Delta;
  /** `hero` is the one figure a screen is about; at most one per grid. */
  size?: "compact" | "default" | "hero";
}) {
  const body = (
    <div
      className={cn(
        "card-surface @container relative flex h-full min-w-0 flex-col gap-2 overflow-hidden p-4 transition-colors duration-150 md:p-5",
        href && "hover:border-primary",
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-surface",
              tone === "warning" && "bg-warning-soft text-warning",
              tone === "danger" && "bg-danger-soft text-danger",
              tone === "success" && "bg-success-soft text-success",
            )}
          >
            <Icon className="size-5" />
          </span>
        )}
        <span className="flex min-w-0 items-center gap-2 font-display text-sm leading-[18px] font-medium">
          {/* Without an icon box the tone is a dot; the hint always says it in words. */}
          {!Icon && tone && (
            <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone === "warning" && "bg-warning", tone === "danger" && "bg-danger", tone === "success" && "bg-success")} />
          )}
          {label}
        </span>
      </span>
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={cn("money", VALUE[size])}>
          {/* The size follows the card, not the amount, so cards side by side match. Room for
              15 characters (৳9,99,99,999.00); a longer figure steps down rather than be cut. */}
          {typeof value === "string" ? <span style={{ fontSize: `min(1em, calc(100cqi / ${(Math.max(15, value.length) * 0.6).toFixed(1)}))` }}>{value}</span> : value}
        </span>
      </span>
      {(hint || delta) && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {/* Past tenfold, the percentage only says the last period was close to nothing. */}
          {delta && Math.abs(delta.pct) <= 999 && <DeltaChip {...delta} />}
          {hint && <span className="wrap-break-word">{hint}</span>}
        </span>
      )}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}
