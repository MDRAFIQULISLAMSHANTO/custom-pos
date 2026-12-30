"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Building2, Pencil, Plus, Ruler, Tag } from "@/components/icons";
import { useRpc } from "@/hooks/use-rpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

export type ProductGroupRow = { id: string; name: string; is_active: boolean; products: number };
type Kind = "companies" | "categories" | "units";
const SAVE = { companies: "save_company", categories: "save_category", units: "save_unit" } as const;
const ICON = { companies: Building2, categories: Tag, units: Ruler } as const;

/**
 * The lists a product is filed under: the company it is bought from (feedback 10), its
 * category and its unit of measure. They are kept the same way, so one component edits all three.
 */
export function ProductGroups({ kind, rows }: { kind: Kind; rows: ProductGroupRow[] }) {
  const t = useTranslations(`settings.${kind}`);
  const [editing, setEditing] = useState<ProductGroupRow | "new" | null>(null);
  const Icon = ICON[kind];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("body")}</p>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {rows.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <span className="flex min-w-0 items-center gap-2">
                <Icon className="size-4 shrink-0 text-subtle-foreground" aria-hidden />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium wrap-break-word">{c.name}</span>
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
      {editing && <GroupDialog kind={kind} row={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function GroupDialog({ kind, row, onClose }: { kind: Kind; row: ProductGroupRow | null; onClose: () => void }) {
  const t = useTranslations(`settings.${kind}`);
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [name, setName] = useState(row?.name ?? "");
  const [active, setActive] = useState(row?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { data } = await run(SAVE[kind], { p_id: row?.id ?? null, p_name: name.trim(), p_is_active: active }, { success: t("saved") });
    setBusy(false);
    if (data) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{row ? t("editTitle") : t("addTitle")}</DialogTitle></DialogHeader>
        <form id="group-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field>
            <FieldLabel htmlFor="group-name">{t("name")}</FieldLabel>
            <Input id="group-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} />
          </Field>
          {row && (
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>{t("activeLabel")}</span>
              <Switch checked={active} onCheckedChange={setActive} />
            </label>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{tc("cancel")}</Button>
          <Button type="submit" form="group-form" disabled={!name.trim() || busy}>{tc("save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
