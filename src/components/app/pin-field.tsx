"use client";

import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

/** Six boxes for an approval PIN, as wide as the space allows. */
export function PinField({ value, onChange, label, disabled }: { value: string; onChange: (pin: string) => void; label: string; disabled?: boolean }) {
  return (
    <InputOTP maxLength={6} containerClassName="w-full" inputMode="numeric" pattern="^[0-9]*$" value={value} onChange={onChange} disabled={disabled} aria-label={label}>
      <InputOTPGroup className="w-full max-w-80">
        {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="h-12 flex-1 text-lg" />)}
      </InputOTPGroup>
    </InputOTP>
  );
}
