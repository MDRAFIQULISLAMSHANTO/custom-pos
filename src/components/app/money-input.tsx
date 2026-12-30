"use client";

import type { ComponentProps } from "react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";

/** Taka amount typed as text (never a float); parse with `tryTaka()`. */
export function MoneyInput({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <InputGroup className={className}>
      <InputGroupAddon className="font-display text-base text-foreground">৳</InputGroupAddon>
      <InputGroupInput inputMode="decimal" autoComplete="off" className="money font-display text-base font-medium" {...props} />
    </InputGroup>
  );
}
