import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Sum = { label: ReactNode; value: ReactNode; strong?: boolean };

/** Lines of a summary panel: what on the left, how much on the right; `strong` is the one that counts. */
export function Sums({ items, className }: { items: Sum[]; className?: string }) {
  return (
    <dl className={cn("flex flex-col gap-2.5 text-sm", className)}>
      {items.map((s, i) => (
        <div key={i} className="flex items-baseline justify-between gap-4">
          <dt className={cn("text-muted-foreground", s.strong && "font-display text-base font-medium text-foreground")}>{s.label}</dt>
          <dd className={cn("money text-right font-display font-medium", s.strong && "text-base font-semibold")}>{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}
