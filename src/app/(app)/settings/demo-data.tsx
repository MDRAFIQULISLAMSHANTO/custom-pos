"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { DatabaseZap, RotateCcw, Rocket, Trash2 } from "lucide-react";
import { useRpc } from "@/hooks/use-rpc";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Badge } from "@/components/ui/badge";

export type DemoStatus = { demo_mode: boolean; shops: number; products: number; sales: number };

type Action = "demo_load" | "demo_reset" | "demo_remove" | "go_live";

/** A destructive step that only runs once the exact word is typed. */
function TypedConfirm({ action, word, label, title, body, icon, variant, onRun, busy }: {
  action: Action; word: string; label: string; title: string; body: ReactNode; icon: ReactNode;
  variant: "default" | "outline" | "destructive"; onRun: (action: Action) => void; busy: boolean;
}) {
  const t = useTranslations("settings.demo");
  const tc = useTranslations("common");
  const [typed, setTyped] = useState("");
  const inputId = `confirm-${action}`;
  return (
    <AlertDialog onOpenChange={(open) => !open && setTyped("")}>
      <AlertDialogTrigger asChild>
        <Button variant={variant} disabled={busy}>{icon} {label}</Button>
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

export function DemoData({ status }: { status: DemoStatus }) {
  const t = useTranslations("settings.demo");
  const { run, refreshing } = useRpc();
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const empty = status.shops === 0 && status.products === 0;

  const onRun = async (action: Action) => {
    setBusy(action);
    const live = action === "go_live";
    const { error } = await run(action, {}, { success: t(`done.${action}`), refresh: !live });
    setBusy(null);
    // Go-live ends every depot admin session, this one included.
    if (live && !error) {
      await supabaseBrowser().auth.signOut({ scope: "local" });
      router.push("/login?reason=signed_out");
    }
  };

  if (!status.demo_mode) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="success">{t("live")}</Badge>
        <p className="text-sm text-muted-foreground">{t("statusOff")}</p>
      </div>
    );
  }

  const working = busy !== null || refreshing;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="warning">{t("demo")}</Badge>
          <p className="text-sm">{t("statusOn")}</p>
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          {t("counts", { shops: status.shops, products: status.products, sales: status.sales })}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {empty ? (
          <TypedConfirm action="demo_load" word="LOAD" label={t("load")} title={t("loadTitle")} body={t("loadBody")}
            icon={<DatabaseZap />} variant="default" onRun={onRun} busy={working} />
        ) : (
          <>
            <TypedConfirm action="demo_reset" word="RESET" label={t("reset")} title={t("resetTitle")} body={t("resetBody")}
              icon={<RotateCcw />} variant="outline" onRun={onRun} busy={working} />
            <TypedConfirm action="demo_remove" word="REMOVE" label={t("remove")} title={t("removeTitle")} body={t("removeBody")}
              icon={<Trash2 />} variant="destructive" onRun={onRun} busy={working} />
          </>
        )}
        <TypedConfirm action="go_live" word="GO LIVE" label={t("goLive")} title={t("goLiveTitle")}
          body={<>{t("goLiveBody")} {t("goLivePassword")}</>}
          icon={<Rocket />} variant="default" onRun={onRun} busy={working} />
      </div>

      {working && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> {t("working")}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("goLiveHint")}</p>
    </div>
  );
}
