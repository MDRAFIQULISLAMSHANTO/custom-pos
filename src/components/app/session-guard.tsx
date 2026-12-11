"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { parseError } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { logout, verifyUnlock } from "@/app/actions/auth";
import { useApp } from "./context";
import { BrandMark } from "./brand-mark";

const HEARTBEAT_MS = 2 * 60 * 1000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "scroll", "touchstart"] as const;

/** Keeps the staff session row alive, signs out revoked users, and locks the screen when idle (ST1/ST4). */
export function SessionGuard({ sessionId }: { sessionId: string | null }) {
  const ctx = useApp();
  const t = useTranslations("auth");
  const [locked, setLocked] = useState(false);
  const [secret, setSecret] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const lastActivity = useRef(0);
  const isStaff = ctx.role === "staff";

  useEffect(() => {
    lastActivity.current = Date.now();
  }, []);

  // Heartbeat: a revoked user or closed session is signed out on the next beat.
  useEffect(() => {
    if (!sessionId) return;
    const beat = async () => {
      const { error } = await supabaseBrowser().rpc("heartbeat", { p_session_id: sessionId });
      if (error) {
        const code = parseError(error).code;
        if (code === "NOT_PERMITTED" || code === "SESSION_CLOSED") await logout("revoked");
      }
    };
    void beat();
    const id = window.setInterval(beat, HEARTBEAT_MS);
    return () => window.clearInterval(id);
  }, [sessionId]);

  // Idle lock.
  useEffect(() => {
    const touch = () => {
      lastActivity.current = Date.now();
    };
    const lockNow = () => setLocked(true);
    for (const e of ACTIVITY_EVENTS) window.addEventListener(e, touch, { passive: true });
    window.addEventListener("pos:lock", lockNow);
    const id = window.setInterval(() => {
      if (Date.now() - lastActivity.current > ctx.idleLockMinutes * 60 * 1000) setLocked(true);
    }, 15_000);
    return () => {
      for (const e of ACTIVITY_EVENTS) window.removeEventListener(e, touch);
      window.removeEventListener("pos:lock", lockNow);
      window.clearInterval(id);
    };
  }, [ctx.idleLockMinutes]);

  const unlock = useCallback(
    (value: string) => {
      start(async () => {
        const ok = await verifyUnlock(value);
        if (ok) {
          setLocked(false);
          setFailed(false);
          setSecret("");
          lastActivity.current = Date.now();
        } else {
          setFailed(true);
          setSecret("");
        }
      });
    },
    [],
  );

  if (!locked) return null;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="idle-title" className="fixed inset-0 z-[100] flex items-center justify-center bg-band p-4">
      <form
        className="flex w-full max-w-sm flex-col items-center gap-5 rounded-3xl bg-background p-6 text-center shadow-float"
        onSubmit={(e) => {
          e.preventDefault();
          unlock(secret);
        }}
      >
        <BrandMark className="size-10 text-base" />
        <div className="flex flex-col gap-1">
          <h2 id="idle-title" className="flex items-center justify-center gap-2 text-section-title">
            <Lock className="size-5" aria-hidden /> {t("idleTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("idleBody")}</p>
        </div>
        <p className="text-sm font-medium">{ctx.displayName}</p>
        <label className="sr-only" htmlFor="unlock-secret">{isStaff ? t("unlockPin") : t("unlockPassword")}</label>
        {isStaff ? (
          <InputOTP
            id="unlock-secret"
            maxLength={6}
            inputMode="numeric"
            pattern="^[0-9]*$"
            value={secret}
            onChange={(v) => {
              setSecret(v);
              if (v.length === 6) unlock(v);
            }}
            autoFocus
          >
            <InputOTPGroup>
              {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} />)}
            </InputOTPGroup>
          </InputOTP>
        ) : (
          <Input id="unlock-secret" type="password" autoFocus value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={t("unlockPassword")} />
        )}
        {failed && <p role="alert" className="text-sm text-danger-text">{t("unlockFailed")}</p>}
        <div className="flex w-full flex-col gap-2">
          {!isStaff && <Button type="submit" size="lg" disabled={pending || !secret}>{t("unlock")}</Button>}
          <Button type="button" variant="ghost" onClick={() => start(() => logout())}>{t("switchUser")}</Button>
        </div>
      </form>
    </div>
  );
}
