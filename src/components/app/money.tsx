import { cn } from "@/lib/utils";
import { formatBDT } from "@/lib/money";

/**
 * Paisa amount as ৳ with lakh grouping. Negative amounts use danger text with a
 * minus sign, and a zero is dimmed: a table column of full-strength ৳0.00 makes
 * the reader check every cell to find the one that is not zero.
 */
export function Money({
  paisa,
  className,
  signed,
  tone = "auto",
}: {
  paisa: number | null | undefined;
  className?: string;
  signed?: boolean;
  tone?: "auto" | "plain";
}) {
  if (paisa === null || paisa === undefined) return <span className={cn("money font-display text-subtle-foreground", className)}>—</span>;
  return (
    <span
      className={cn(
        "money font-display font-medium",
        tone === "auto" && paisa < 0 && "text-danger-text",
        tone === "auto" && paisa === 0 && "text-subtle-foreground",
        className,
      )}
    >
      {formatBDT(paisa, { signed })}
    </span>
  );
}
