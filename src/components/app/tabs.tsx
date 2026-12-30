"use client";

import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/**
 * Two controls that were doing one another's job, now told apart.
 *
 * `TabBar` switches which *view* you are on — a different set of rows, a
 * different page of the same subject. It reads as a bar: one line of labels
 * over a hairline, the current one underlined. It is never a filter, so it
 * sits above the filter strip, full-bleed, and scrolls sideways on a phone.
 *
 * `Segmented` picks a *value* inside a form or a toolbar — retail or
 * wholesale, cash or bKash, daily or monthly. It reads as one control: a
 * recessed track with the chosen option lifted out of it in white.
 *
 * Both were shipping as detached outline pills whose selected state was a
 * grey fill one shade off the hover fill, which is why no tab bar in the app
 * announced where you were.
 */

export type TabOption = { value: string; label: ReactNode; count?: number; disabled?: boolean };

export function TabBar({
  value,
  options,
  onChange,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  options: TabOption[];
  onChange: (value: string) => void;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div
      className={cn(
        // Full-bleed on a phone so the hairline meets both edges; inside the
        // gutter from 768px, where it lines up with the content it heads.
        "no-scrollbar -mx-4 mb-4 overflow-x-auto border-b px-4 md:mx-0 md:px-0 print:hidden",
        className,
      )}
    >
      <div role="tablist" aria-label={ariaLabel} aria-orientation="horizontal" className="flex w-max min-w-full gap-1">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={o.disabled}
              onClick={() => onChange(o.value)}
              className={cn(
                "relative -mb-px flex h-11 shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 font-display text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors duration-150",
                "hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
                active && "border-primary text-foreground",
              )}
            >
              {o.label}
              {typeof o.count === "number" && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-px text-xs font-medium tabular-nums",
                    active ? "bg-primary-soft text-foreground" : "bg-band text-muted-foreground",
                  )}
                >
                  {o.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The track. One control, not a row of loose pills. */
export function Segmented({ className, ...props }: ComponentProps<typeof ToggleGroup>) {
  return (
    <ToggleGroup
      {...props}
      spacing={0}
      className={cn("h-11 w-fit max-w-full gap-0 rounded-full bg-band p-1", className)}
    />
  );
}

/** The option lifted out of the track when it is the one in force. */
export function SegmentedItem({ className, ...props }: ComponentProps<typeof ToggleGroupItem>) {
  return (
    <ToggleGroupItem
      {...props}
      className={cn(
        "h-full min-w-0 rounded-full! border-0 bg-transparent px-4! font-display text-sm font-medium text-muted-foreground transition-colors duration-150",
        "hover:bg-background/60 hover:text-foreground",
        "data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-[0_1px_2px_rgb(10_13_20/0.06)]",
        "disabled:pointer-events-none disabled:opacity-40",
        className,
      )}
    />
  );
}

/**
 * A set of options too many, or too variable in length, to sit in a track —
 * payment methods, which run to five and are translated. They wrap, so they
 * cannot share one recessed track without the track breaking; instead each is
 * an outline pill and the chosen one gets an olive line and a soft olive fill.
 */
export function ChoiceChips({ className, ...props }: ComponentProps<typeof ToggleGroup>) {
  return <ToggleGroup {...props} spacing={2} className={cn("flex-wrap gap-2", className)} />;
}

export function ChoiceChip({ className, ...props }: ComponentProps<typeof ToggleGroupItem>) {
  return (
    <ToggleGroupItem
      {...props}
      className={cn(
        "h-11 gap-2 rounded-full border border-line-strong bg-background px-4 font-display text-sm font-medium text-foreground transition-colors duration-150",
        "hover:bg-muted",
        "data-[state=on]:border-primary data-[state=on]:bg-primary-soft data-[state=on]:text-foreground",
        "disabled:pointer-events-none disabled:opacity-40",
        className,
      )}
    />
  );
}
