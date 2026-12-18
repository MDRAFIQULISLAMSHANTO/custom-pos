"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Building2, Pencil, Plus } from "lucide-react";
import { useRpc } from "@/hooks/use-rpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export type CompanyRow = { id: string; name: string; is_active: boolean; products: number };

/** Feedback 10: the companies the depot buys from. Products and stock group by them. */
export function Companies({ companies }: { companies: CompanyRow[] }) {
  const t = useTranslations("settings.companies");
  const [editing, setEditing] = useState<CompanyRow | "new" | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("body")}</p>
      {companies.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {companies.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="flex min-w-0 items-center gap-2">
                <Building2 className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{t("products", { count: c.products })}</span>
                </span>
                {!c.is_active && <Badge variant="muted">{t("inactive")}</Badge>}
              </span>
              <Button variant="ghost" size="icon-sm" onClick={() => setEditing(c)} aria-label={t("edit", { name: c.name })}><Pencil /></Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" className="self-start" onClick={() => setEditing("new")}><Plus /> {t("add")}</Button>
      {editing && <CompanyDialog company={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CompanyDialog({ company, onClose }: { company: CompanyRow | null; onClose: () => void }) {
  const t = useTranslations("settings.companies");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [name, setName] = useState(company?.name ?? "");
  const [active, setActive] = useState(company?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { data } = await run("save_company", { p_id: company?.id ?? null, p_name: name.trim(), p_is_active: active }, { success: t("saved") });
    setBusy(false);
    if (data) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{company ? t("editTitle") : t("addTitle")}</DialogTitle></DialogHeader>
        <form id="company-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field>
            <FieldLabel htmlFor="company-name">{t("name")}</FieldLabel>
            <Input id="company-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
          </Field>
          {company && (
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>{t("activeLabel")}</span>
              <Switch checked={active} onCheckedChange={setActive} />
            </label>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{tc("cancel")}</Button>
          <Button type="submit" form="company-form" disabled={!name.trim() || busy}>{tc("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
