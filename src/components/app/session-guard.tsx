"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { supabaseBrowser } from "@/lib/supabase/client";
import { parseError } from "@/lib/errors";
import { screenLock } from "@/lib/screen-lock";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { logout, verifyUnlock, type SecretResult } from "@/app/actions/auth";
import { useApp } from "./context";
import { Notice } from "./notice";
import { SaveButton } from "./save-button";
import { Avatar, LanguageToggle } from "./user-menu";

const HEARTBEAT_MS = 2 * 60 * 1000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "scroll", "touchstart"] as const;

/** Keeps the staff session row alive, signs out revoked users, and locks the screen when idle (ST1/ST4). */
export function SessionGuard({ sessionId, startLocked, children }: {
  sessionId: string | null;
  /** The server already knows the screen is locked and sent no page (src/app/lock). */
  startLocked?: boolean;
  children?: ReactNode;
}) {
  const ctx = useApp();
  const t = useTranslations("auth");
  const session = sessionId ?? "unknown";
  const lockedSession = useSyncExternalStore(screenLock.subscribe, screenLock.get, () => null);
  const locked = lockedSession !== null && (!sessionId || lockedSession === session);
  const [secret, setSecret] = useState("");
  const [failed, setFailed] = useState<SecretResult["error"]>();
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
        if (code === "NOT_PERMITTED") await logout("revoked");
        // Signed in somewhere else, or silent for too long: still welcome, so it says so.
        if (code === "SESSION_CLOSED") await logout("closed");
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
        const { error } = await verifyUnlock(value);
        if (!error) {
          screenLock.set(null);
          setFailed(undefined);
          setSecret("");
          lastActivity.current = Date.now();
        } else {
          setFailed(error);
          setSecret("");
        }
      });
    },
    [],
  );

  const shown = locked || Boolean(startLocked);
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const lock = useRef<HTMLDivElement>(null);

  // While locked the page is taken out of the document, not only covered: nothing of it
  // can be read or scrolled. React still holds it, so what was typed is there again after.
  useLayoutEffect(() => {
    const home = outer.current;
    const page = inner.current;
    if (!shown || !home || !page) return;
    const scroll = window.scrollY;
    page.remove();
    // An open window sits beside the page, in the body. So does this lock, which stays, as do the messages.
    const windows = [...document.body.children].filter(
      (el): el is HTMLElement => el instanceof HTMLElement && !el.contains(home) && el !== lock.current && !el.matches("script, style, next-route-announcer, section[aria-live]"),
    );
    const before = windows.map((el) => el.style.display);
    windows.forEach((el) => el.style.setProperty("display", "none", "important"));
    return () => {
      home.append(page);
      windows.forEach((el, n) => { el.style.display = before[n] ?? ""; });
      window.scrollTo(0, scroll);
    };
  }, [shown]);

  // The lock that came in place of a page: once it is lifted, here or in another tab, load that page.
  useEffect(() => {
    if (!startLocked) return;
    if (screenLock.get() === null) screenLock.set(session);
    return screenLock.subscribe(() => {
      if (screenLock.get() === null) window.location.reload();
    });
  }, [startLocked, session]);

  const secretLabel = isStaff ? t("sixPin") : t("yourPassword");
  const ready = isStaff ? secret.length === 6 : secret !== "";
  return (
    <>
      <div ref={outer} className="contents">
        <div ref={inner} className="contents">{children}</div>
      </div>
      {shown && (
        <div ref={lock} role="dialog" aria-modal="true" aria-label={t("lockedLabel")} className="pointer-events-auto fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-background p-4">
          <LanguageToggle className="absolute top-4 right-4 sm:top-6 sm:right-8" />
          <form
            className="card-surface no-marks flex w-full max-w-[440px] flex-col gap-5 p-6 md:p-8"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && !pending) unlock(secret);
            }}
          >
            <div className="flex flex-col items-center gap-3 text-center">
              <Avatar name={ctx.displayName} className="size-14 text-xl font-semibold" />
              <div className="flex flex-col gap-1">
                <h2 className="text-page-title">{ctx.displayName}</h2>
                <p className="text-sm text-muted-foreground">{t("idleBody")}</p>
              </div>
            </div>
            {failed && <Notice tone="danger">{failed === "locked" || failed === "busy" ? t(failed) : isStaff ? t("wrongPin") : t("wrongPassword")}</Notice>}
            {isStaff ? (
              <div className="flex flex-col gap-2">
                <label className="field-label" htmlFor="unlock-secret">{secretLabel}</label>
                <InputOTP
                  id="unlock-secret"
                  maxLength={6}
                  containerClassName="w-full"
                  inputMode="numeric"
                  pattern="^[0-9]*$"
                  value={secret}
                  onChange={(v) => {
                    setSecret(v);
                    if (v.length === 6) unlock(v);
                  }}
                  autoFocus
                >
                  <InputOTPGroup className="w-full">
                    {[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="flex-1" />)}
                  </InputOTPGroup>
                </InputOTP>
              </div>
            ) : (
              <Field missing={t("passwordEmpty")}>
                <FieldLabel htmlFor="unlock-secret">{secretLabel}</FieldLabel>
                <Input id="unlock-secret" type="password" autoComplete="current-password" autoFocus required value={secret} onChange={(e) => setSecret(e.target.value)} />
              </Field>
            )}
            <SaveButton type="submit" size="lg" ready={ready} reason={isStaff ? t("pinIncomplete") : undefined} disabled={pending}>{t("unlock")}</SaveButton>
            <button type="button" className="text-action self-center" onClick={() => start(() => logout())}>{t("switchUser")}</button>
          </form>
        </div>
      )}
    </>
  );
}
