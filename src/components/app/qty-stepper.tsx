"use client";

import { Minus, Plus } from "@/components/icons";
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
    <div className="flex w-fit items-center rounded-full border border-input bg-background has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/24" role="group" aria-label={label ?? t("quantity")}>
      <Button type="button" variant="ghost" size="icon" onClick={() => set(value - 1)} disabled={value <= min} aria-label="−1">
        <Minus />
      </Button>
      <input
        inputMode="numeric"
        className="money h-10 w-10 bg-transparent text-center font-display text-base font-medium outline-none!"
        value={value}
        aria-label={label ?? t("quantity")}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
          if (Number.isFinite(n)) set(n);
        }}
        onFocus={(e) => e.currentTarget.select()}
      />
      <Button type="button" variant="ghost" size="icon" onClick={() => set(value + 1)} disabled={max !== undefined && value >= max} aria-label="+1">
        <Plus />
      </Button>
    </div>
  );
}
