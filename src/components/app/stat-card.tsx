import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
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
        "inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums",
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
  value,
  hint,
  href,
  tone,
  delta,
  size = "default",
}: {
  label: ReactNode;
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
        "card-surface relative flex h-full min-w-0 flex-col gap-0.5 overflow-hidden p-3.5 transition-shadow duration-150 md:p-4",
        href && "hover:shadow-float",
      )}
    >
      {/* Tone is a 3px edge, not a filled card. A tinted block the size of a
          card reads as an error state even when it is only a warning. */}
      {tone && (
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-0 left-0 w-[3px]",
            tone === "warning" && "bg-warning",
            tone === "danger" && "bg-danger",
            tone === "success" && "bg-success",
          )}
        />
      )}
      <span className="field-label truncate">{label}</span>
      <span className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={cn("money", VALUE[size])}>{value}</span>
        {delta && <DeltaChip {...delta} />}
      </span>
      {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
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
