"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { DatabaseZap, RotateCcw, Trash2 } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { logout } from "@/app/actions/auth";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Notice } from "@/components/app/notice";

export type DemoStatus = { demo_mode: boolean; shops: number; products: number; sales: number };

type Action = "demo_load" | "demo_reset" | "demo_remove" | "go_live";

/** A destructive step that only runs once the exact word is typed. */
function TypedConfirm({ action, word, label, title, body, variant, onRun, busy }: {
  action: Action; word: string; label: string; title: string; body: ReactNode;
  variant: "default" | "outline" | "destructive"; onRun: (action: Action) => void; busy: boolean;
}) {
  const t = useTranslations("settings.demo");
  const tc = useTranslations("common");
  const [typed, setTyped] = useState("");
  const inputId = `confirm-${action}`;
  return (
    <AlertDialog onOpenChange={(open) => !open && setTyped("")}>
      <AlertDialogTrigger asChild>
        <Button variant={variant} disabled={busy}>{label}</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={inputId}>{t("typeToConfirm", { word })}</Label>
          <Input id={inputId} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant={variant === "destructive" ? "destructive" : "default"}
            disabled={typed !== word}
            onClick={() => onRun(action)}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Runs one of the steps and says so while it works: a reload of a month of sales takes seconds. */
function useDemoAction() {
  const t = useTranslations("settings.demo");
  const { run, refreshing } = useRpc();
  const [busy, setBusy] = useState(false);
  const onRun = async (action: Action) => {
    setBusy(true);
    const live = action === "go_live";
    const { error } = await run(action, {}, { success: t(`done.${action}`), refresh: !live });
    setBusy(false);
    // Go-live ends every depot admin session, this one included. The app's
    // own logout clears the cookies and redirects on the server, so no
    // signed-in screen survives in the client router cache.
    if (live && !error) await logout("signed_out");
  };
  return { onRun, working: busy || refreshing };
}

function Working() {
  const t = useTranslations("settings.demo");
  return <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner /> {t("working")}</p>;
}

function Row({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 py-4 first:pt-0 last:pb-0">
      <span className="text-muted-foreground [&>svg]:size-5" aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-display text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{body}</p>
      </div>
      {action}
    </li>
  );
}

/** Sample data: load it, load it again or clear it away. */
export function PracticeActions({ empty }: { empty: boolean }) {
  const t = useTranslations("settings.demo");
  const { onRun, working } = useDemoAction();
  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y">
        {empty ? (
          <Row icon={<DatabaseZap />} title={t("load")} body={t("loadBody")} action={
            <TypedConfirm action="demo_load" word="LOAD" label={t("load")} title={t("loadTitle")} body={t("loadBody")} variant="default" onRun={onRun} busy={working} />} />
        ) : (
          <>
            <Row icon={<RotateCcw />} title={t("reset")} body={t("resetBody")} action={
              <TypedConfirm action="demo_reset" word="RESET" label={t("reset")} title={t("resetTitle")} body={t("resetBody")} variant="outline" onRun={onRun} busy={working} />} />
            <Row icon={<Trash2 />} title={t("remove")} body={t("removeBody")} action={
              <TypedConfirm action="demo_remove" word="REMOVE" label={t("remove")} title={t("removeTitle")} body={t("removeBody")} variant="destructive" onRun={onRun} busy={working} />} />
          </>
        )}
      </ul>
      {working && <Working />}
    </div>
  );
}

/** The step from practice to real records. It cannot be taken back, so the word is typed. */
export function GoLive() {
  const t = useTranslations("settings.demo");
  const tl = useTranslations("settings.live");
  const { onRun, working } = useDemoAction();
  return (
    <div className="flex flex-col gap-4">
      <Notice tone="warning">{tl("permanent")}</Notice>
      <div className="self-end">
        <TypedConfirm action="go_live" word="GO LIVE" label={t("goLive")} title={t("goLiveTitle")}
          body={<>{t("goLiveBody")} {t("goLivePassword")}</>} variant="default" onRun={onRun} busy={working} />
      </div>
      {working && <Working />}
    </div>
  );
}
