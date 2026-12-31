import type { OpeningStatus } from "./types";

export type OpeningLine = OpeningStatus["items"][number];

/**
 * Where one line of the opening checklist stands. `changed` means Faiyaz's own
 * figure moved after the check, so the line must be compared again; the
 * database refuses the sign-off for the same reason.
 */
export function openingState(line: OpeningLine): "unchecked" | "changed" | "matches" | "explained" {
  if (line.old_value === null || line.now_value === null) return "unchecked";
  if (line.value !== null && line.value !== line.now_value) return "changed";
  return line.old_value === line.now_value ? "matches" : "explained";
}
