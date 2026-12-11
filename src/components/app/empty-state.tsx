import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

/**
 * An empty list is a state, not a hole. A dashed outline around a grey
 * sentence is the look of a thing not built yet; this is the same paper every
 * other content block sits on, with the one action that fills it.
 */
export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="card-surface flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        {icon ?? <Inbox className="size-[18px]" aria-hidden />}
      </span>
      <p className="text-card-title">{title}</p>
      {description && <p className="max-w-sm text-[13px] leading-5 text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
