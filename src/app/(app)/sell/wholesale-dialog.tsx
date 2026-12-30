"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { supabaseBrowser } from "@/lib/supabase/client";
import { parseError } from "@/lib/errors";
import { useErrorMessage } from "@/hooks/use-rpc";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

/** R5: a staff member switches to wholesale only with an admin's approval PIN. */
export function WholesaleDialog({
  open,
  onOpenChange,
  shopId,
  onApproved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shopId: string;
  onApproved: (approval: { id: string; name: string }) => void;
}) {
  const t = useTranslations("sell");
  const message = useErrorMessage();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // The box is disabled while the PIN is checked, which drops its focus. After
  // a wrong PIN it has to be ready for the next try without a tap.
  useEffect(() => {
    if (error && !busy) input.current?.focus();
  }, [error, busy]);

  const submit = async (value: string) => {
    setBusy(true);
    const { data, error: rpcError } = await supabaseBrowser().rpc("approve_wholesale", { p_shop_id: shopId, p_pin: value });
    setBusy(false);
    setPin("");
    if (rpcError || !data?.ok) {
      setError(message(parseError(rpcError ?? data?.error)));
      return;
    }
    setError(null);
    onApproved({ id: data.approval_id, name: data.approved_by_name });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); setError(null); setPin(""); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("wholesaleTitle")}</DialogTitle>
          <DialogDescription>{t("wholesaleBody")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3 py-2">
          <InputOTP
            ref={input}
            maxLength={6}
            containerClassName="w-full justify-center"
            inputMode="numeric"
            pattern="^[0-9]*$"
            value={pin}
            disabled={busy}
            onChange={(v) => {
              setPin(v);
              if (v.length === 6) void submit(v);
            }}
            autoFocus
            aria-label={t("wholesaleTitle")}
          >
            <InputOTPGroup className="w-full max-w-80">
              {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="h-12 flex-1 text-lg" />)}
            </InputOTPGroup>
          </InputOTP>
          {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
