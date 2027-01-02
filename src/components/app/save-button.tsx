"use client";

import type { ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * A form's save button. It is never grey: a grey button does not say what is missing.
 * Pressed while the form is not ready, it marks every empty required field, moves to
 * the first one and saves nothing. `reason` is said when no single field is to blame.
 */
export function SaveButton({
  ready,
  reason,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Button>, "ref"> & { ready: boolean; reason?: string }) {
  const t = useTranslations("common");
  return (
    <Button
      {...props}
      onClick={(e) => {
        const button = e.currentTarget;
        const area = (button.form ?? button.closest<HTMLElement>("form, [data-form], [role='dialog'], [role='alertdialog']"));
        if (ready) {
          area?.removeAttribute("data-attempted");
          onClick?.(e);
          return;
        }
        e.preventDefault();
        area?.setAttribute("data-attempted", "");
        const first = area?.querySelector<HTMLElement>(":is(input, select, textarea):required:invalid, [aria-invalid='true']");
        if (first) first.focus();
        if (!first || reason) toast.error(reason ?? t("checkForm"));
      }}
    />
  );
}
