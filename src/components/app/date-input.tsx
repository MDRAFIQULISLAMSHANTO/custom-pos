"use client";

import { useState, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { useDates } from "@/hooks/use-dates";
import { Input } from "@/components/ui/input";

/**
 * The browser's own date box writes 01/01/2027 in whatever order the computer likes.
 * Here the date reads "1 Jan 2027", as everywhere else, until someone edits it.
 */
export function DateInput({ value, className, onFocus, onBlur, ...props }: Omit<ComponentProps<"input">, "type" | "value"> & { value: string }) {
  const { formatDate } = useDates();
  const [editing, setEditing] = useState(false);
  const shown = !editing && /^\d{4}-\d{2}-\d{2}$/.test(value);
  return (
    <div data-slot="date-input" className={cn("relative", className)}>
      <Input
        {...props}
        type="date"
        value={value}
        onFocus={(e) => { setEditing(true); onFocus?.(e); }}
        onBlur={(e) => { setEditing(false); onBlur?.(e); }}
        className={cn("pr-4", shown && "text-transparent")}
      />
      {shown && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-5 flex items-center text-base text-foreground">{formatDate(value)}</span>}
    </div>
  );
}
