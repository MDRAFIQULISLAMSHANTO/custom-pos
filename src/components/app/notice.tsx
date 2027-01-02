import type { ReactNode } from "react";
import { AlertTriangle, CircleAlert, InfoIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

const TONES = {
  danger: { box: "border-danger-line bg-danger-soft text-danger-text", icon: CircleAlert },
  warning: { box: "border-warning-line bg-warning-soft text-warning-text", icon: AlertTriangle },
  info: { box: "border-info-line bg-info-soft text-info-text", icon: InfoIcon },
  neutral: { box: "bg-surface text-foreground", icon: InfoIcon },
};

/** One thing to know before going on, with at most one action at its end. */
export function Notice({ tone = "info", children, action, className }: {
  tone?: keyof typeof TONES;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const { box, icon: Icon } = TONES[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex items-start gap-3 rounded-lg border px-4 py-3 text-sm", box, className)}>
      <Icon className="size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 self-center">{children}</div>
      {action}
    </div>
  );
}
