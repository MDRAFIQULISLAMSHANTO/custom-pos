"use client";

import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function QtyStepper({
  value,
  onChange,
  min = 1,
  max,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label?: string;
}) {
  const t = useTranslations("common");
  const set = (v: number) => onChange(Math.max(min, max === undefined ? v : Math.min(max, v)));
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label ?? t("quantity")}>
      <Button type="button" variant="outline" size="icon-sm" onClick={() => set(value - 1)} disabled={value <= min} aria-label="−1">
        <Minus />
      </Button>
      <input
        inputMode="numeric"
        className="money h-9 w-12 rounded-lg border border-input bg-background text-center text-base"
        value={value}
        aria-label={label ?? t("quantity")}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
          if (Number.isFinite(n)) set(n);
        }}
        onFocus={(e) => e.currentTarget.select()}
      />
      <Button type="button" variant="outline" size="icon-sm" onClick={() => set(value + 1)} disabled={max !== undefined && value >= max} aria-label="+1">
        <Plus />
      </Button>
    </div>
  );
}
