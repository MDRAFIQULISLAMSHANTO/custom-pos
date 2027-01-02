"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRpc } from "@/hooks/use-rpc";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SaveButton } from "@/components/app/save-button";

/**
 * The lists a product is filed under: the company it is bought from (feedback 10), its
 * category and its unit of measure. They are kept the same way, so one set of windows edits all three.
 */
export type GroupKind = "companies" | "categories" | "units";
export type ProductGroupRow = { id: string; name: string; is_active: boolean; products: number };
const SAVE = { companies: "save_company", categories: "save_category", units: "save_unit" } as const;

export function AddGroupButton({ kind }: { kind: GroupKind }) {
  const t = useTranslations(`settings.${kind}`);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("add")}</Button>
      {open && <NameDialog kind={kind} row={null} onClose={() => setOpen(false)} />}
    </>
  );
}

export function GroupActions({ kind, row }: { kind: GroupKind; row: ProductGroupRow }) {
  const t = useTranslations(`settings.${kind}`);
  const ta = useTranslations("settings.listActions");
  const { run } = useRpc();
  const [open, setOpen] = useState<"rename" | "remove" | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="flex items-center justify-end gap-4">
      {row.is_active ? (
        <>
          <button type="button" className="text-action" aria-label={ta("renameTitle", { name: row.name })} onClick={() => setOpen("rename")}>{ta("rename")}</button>
          <button type="button" className="text-action text-destructive!" aria-label={`${ta("remove")} ${row.name}`} onClick={() => setOpen("remove")}>{ta("remove")}</button>
        </>
      ) : (
        <button type="button" className="text-action" disabled={busy} onClick={async () => {
          setBusy(true);
          await run(SAVE[kind], { p_id: row.id, p_name: row.name, p_is_active: true }, { success: t("restored") });
          setBusy(false);
        }}>{ta("useAgain")}</button>
      )}
      {open === "rename" && <NameDialog kind={kind} row={row} onClose={() => setOpen(null)} />}
      {open === "remove" && <RemoveDialog kind={kind} row={row} onClose={() => setOpen(null)} />}
    </span>
  );
}

function NameDialog({ kind, row, onClose }: { kind: GroupKind; row: ProductGroupRow | null; onClose: () => void }) {
  const t = useTranslations(`settings.${kind}`);
  const ta = useTranslations("settings.listActions");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [name, setName] = useState(row?.name ?? "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { data } = await run(SAVE[kind], { p_id: row?.id ?? null, p_name: name.trim(), p_is_active: true }, { success: t("saved") });
    setBusy(false);
    if (data) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{row ? ta("renameTitle", { name: row.name }) : t("add")}</DialogTitle>
        </DialogHeader>
        <form id="group-form" className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !busy) void save(); }}>
          <Field>
            <FieldLabel htmlFor="group-name">{t("name")}</FieldLabel>
            <Input id="group-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} required />
          </Field>
          <DialogDescription>{ta("visible")}</DialogDescription>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{tc("cancel")}</Button>
          <SaveButton type="submit" form="group-form" ready={Boolean(name.trim())} disabled={busy}>{tc("save")}</SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Products keep the name they were filed under, so one still in use is not taken away. */
function RemoveDialog({ kind, row, onClose }: { kind: GroupKind; row: ProductGroupRow; onClose: () => void }) {
  const t = useTranslations(`settings.${kind}`);
  const ta = useTranslations("settings.listActions");
  const tc = useTranslations("common");
  const { run } = useRpc();
  const [busy, setBusy] = useState(false);
  const inUse = row.products > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{inUse ? t("inUseTitle", { name: row.name }) : t("removeTitle", { name: row.name })}</DialogTitle>
          <DialogDescription>{inUse ? t("inUseBody", { count: row.products }) : t("removeBody")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{inUse ? tc("close") : tc("cancel")}</Button>
          {!inUse && (
            <Button variant="destructive" disabled={busy} onClick={async () => {
              setBusy(true);
              const { error } = await run(SAVE[kind], { p_id: row.id, p_name: row.name, p_is_active: false }, { success: t("removed") });
              setBusy(false);
              if (!error) onClose();
            }}>{ta("remove")}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
