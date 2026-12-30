"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useTranslations } from "next-intl";
import { supabaseBrowser } from "@/lib/supabase/client";
import { parseError } from "@/lib/errors";
import { screenLock } from "@/lib/screen-lock";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { logout, verifyUnlock } from "@/app/actions/auth";
import { useApp } from "./context";
import { Avatar, LanguageToggle } from "./user-menu";

const HEARTBEAT_MS = 2 * 60 * 1000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "scroll", "touchstart"] as const;

/** Keeps the staff session row alive, signs out revoked users, and locks the screen when idle (ST1/ST4). */
export function SessionGuard({ sessionId }: { sessionId: string | null }) {
  const ctx = useApp();
  const t = useTranslations("auth");
  const session = sessionId ?? "unknown";
  const lockedSession = useSyncExternalStore(screenLock.subscribe, screenLock.get, () => null);
  const locked = lockedSession !== null && (!sessionId || lockedSession === session);
  const [secret, setSecret] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const lastActivity = useRef(0);
  const isStaff = ctx.role === "staff";

  useEffect(() => {
    lastActivity.current = Date.now();
  }, []);

  useEffect(() => {
    if (sessionId) return screenLock.follow(sessionId, () => window.location.reload());
  }, [sessionId]);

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
      const now = Date.now();
      if (now - lastActivity.current > 5_000) screenLock.touch(now);
      lastActivity.current = now;
    };
    const lockNow = () => screenLock.set(session);
    for (const e of ACTIVITY_EVENTS) window.addEventListener(e, touch, { passive: true });
    window.addEventListener("pos:lock", lockNow);
    const id = window.setInterval(() => {
      const last = Math.max(lastActivity.current, screenLock.lastTouch());
      if (Date.now() - last > ctx.idleLockMinutes * 60 * 1000) screenLock.set(session);
    }, 15_000);
    return () => {
      for (const e of ACTIVITY_EVENTS) window.removeEventListener(e, touch);
      window.removeEventListener("pos:lock", lockNow);
      window.clearInterval(id);
    };
  }, [ctx.idleLockMinutes, session]);

  const unlock = useCallback(
    (value: string) => {
      start(async () => {
        const ok = await verifyUnlock(value);
        if (ok) {
          screenLock.set(null);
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
    <div role="dialog" aria-modal="true" aria-labelledby="idle-title" className="fixed inset-0 z-[100] flex items-center justify-center bg-surface p-4">
      <LanguageToggle className="absolute top-4 right-4 sm:top-6 sm:right-8" />
      <form
        className="card-surface flex w-full max-w-[440px] flex-col items-center gap-5 p-6 text-center md:p-8"
        onSubmit={(e) => {
          e.preventDefault();
          unlock(secret);
        }}
      >
        <Avatar name={ctx.displayName} className="size-14 text-xl font-semibold" />
        <div className="flex flex-col gap-1">
          <h2 id="idle-title" className="text-page-title">{t("idleTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("idleBody")}</p>
        </div>
        <p className="font-display text-base font-medium">{ctx.displayName}</p>
        <label className="sr-only" htmlFor="unlock-secret">{isStaff ? t("unlockPin") : t("unlockPassword")}</label>
        {isStaff ? (
          <InputOTP
            id="unlock-secret"
            maxLength={6}
            containerClassName="w-full justify-center"
            inputMode="numeric"
            pattern="^[0-9]*$"
            value={secret}
            onChange={(v) => {
              setSecret(v);
              if (v.length === 6) unlock(v);
            }}
            autoFocus
          >
            <InputOTPGroup className="w-full max-w-80">
              {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="flex-1" />)}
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
