import type { ReactNode } from "react";
import { ChevronRight } from "@/components/icons";

type Side = { label: ReactNode; value: ReactNode };

/** What is true now and what will be true after: the question a confirmation has to answer. */
export function BeforeAfter({ before, after }: { before: Side; after: Side }) {
  return (
    <dl className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-lg bg-surface p-4 text-sm">
      <div className="min-w-0"><dt className="text-muted-foreground">{before.label}</dt><dd className="mt-0.5 font-display text-base font-medium">{before.value}</dd></div>
      <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      <div className="min-w-0"><dt className="text-muted-foreground">{after.label}</dt><dd className="mt-0.5 font-display text-base font-medium">{after.value}</dd></div>
    </dl>
  );
}
