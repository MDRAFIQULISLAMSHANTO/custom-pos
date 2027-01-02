import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The paper a content block sits on: white, 16px corners, one line around it. */
export function Section({
  id,
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  /** Names the section by its title, so it is a landmark screen readers can jump to. */
  id?: string;
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  // Lists bring their own cell padding and run edge to edge under the title.
  const flush = /(^|\s)p-0(\s|$)/.test(bodyClassName ?? "");
  const titleId = id && title ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={titleId} className={cn("card-surface overflow-hidden", className)}>
      {(title || actions) && (
        <header className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 md:px-6 md:pt-5", flush && "pb-3 md:pb-4")}>
          {title && <h2 id={titleId} className="text-section-title">{title}</h2>}
          {actions && <div className="ml-auto flex items-center gap-2 print:hidden">{actions}</div>}
        </header>
      )}
      <div className={cn(!flush && "p-4 md:px-6 md:py-5", "[&>.card-surface]:rounded-none [&>.card-surface]:border-0 [&>.card-surface_.list-table]:pt-0", bodyClassName)}>{children}</div>
    </section>
  );
}

/**
 * The strip a screen's filters live in. Loose controls above a table compete
 * with the figures they filter; in one row they read as the dial,
 * not the data. `meta` is the right-aligned scale of what is shown —
 * a table of unknown length tells you nothing about how much there is.
 */
export function Toolbar({ children, meta }: { children?: ReactNode; meta?: ReactNode }) {
  // A bordered box holding nothing but a row count is chrome for its own sake:
  // with no filters to hold, the count goes out on its own above the table.
  if (!children) {
    return meta ? (
      <div className="mb-2 flex justify-end px-1 text-sm text-muted-foreground tabular-nums print:hidden">{meta}</div>
    ) : null;
  }
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 print:hidden">
      {/* max-w-full: a wrapping row inside a wrapping row keeps its one-line
          width unless capped, and on a phone that pushed the page sideways. */}
      <div className="flex min-w-0 max-w-full flex-wrap items-end gap-3">{children}</div>
      {meta && <span className="ml-auto self-center text-sm text-muted-foreground tabular-nums">{meta}</span>}
    </div>
  );
}

export type Fact = { label: ReactNode; value: ReactNode };

/**
 * The strip of labelled facts under a document's title — status, totals, who
 * and when. Four screens had grown their own copy of this markup and two
 * others ran the same figures together into the page description, where a
 * number reads as prose. Columns follow the number of facts.
 */
export function Facts({ items, children, className }: { items: Fact[]; children?: ReactNode; className?: string }) {
  const cols = items.length === 5 ? "md:grid-cols-5" : items.length >= 4 ? "md:grid-cols-4" : items.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2";
  return (
    <Section className={cn("mb-4", className)}>
      <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-3 text-sm", cols)}>
        {items.map((f, i) => (
          <div key={i} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{f.label}</dt>
            <dd className="mt-0.5 font-display font-medium">{f.value}</dd>
          </div>
        ))}
        {children}
      </dl>
    </Section>
  );
}
