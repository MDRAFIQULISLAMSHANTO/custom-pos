import { getTranslations } from "next-intl/server";
import { requireRole } from "@/lib/session";
import { db } from "@/lib/data";
import { param, type SearchParams } from "@/lib/params";
import type { Customer } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { DataList } from "@/components/app/data-list";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { TabFilter } from "@/components/app/filters";
import { Toolbar } from "@/components/app/card-section";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatBDT } from "@/lib/money";
import { AddCustomerButton } from "./customer-actions";

export default async function CustomersPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requireRole("shop_admin", "staff");
  const t = await getTranslations("customers");
  const tc = await getTranslations("common");
  const sp = await searchParams;
  const q = (param(sp, "q") ?? "").trim().toLowerCase();
  const withDue = param(sp, "view") === "due";
  const supabase = await db();
  const [{ data }, { data: dues }] = await Promise.all([
    supabase.from("customers").select("*").eq("shop_id", ctx.shop.id).order("name"),
    supabase.rpc("customer_dues", { p_shop_id: ctx.shop.id }),
  ]);
  const dueMap = new Map(((dues ?? []) as { customer_id: string; due_paisa: number }[]).map((d) => [d.customer_id, Number(d.due_paisa)]));
  const rows = ((data ?? []) as Customer[])
    .map((c) => ({ ...c, due: dueMap.get(c.id) ?? 0 }))
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q))
    .filter((c) => !withDue || c.due > 0);
  const totalDue = rows.reduce((a, c) => a + c.due, 0);
  return (
    <>
      <PageHeader title={t("title")} description={`${t("description")} · ${t("due")} ${formatBDT(totalDue)}`} actions={<AddCustomerButton shopId={ctx.shop.id} />} />
      {/* A tab strip is not a filter: it switches which customers you are
          looking at, so it heads the screen rather than sitting in the dial. */}
      <TabFilter
        paramName="view"
        value={withDue ? "due" : "all"}
        options={[{ value: "all", label: tc("all") }, { value: "due", label: t("withDue") }]}
      />
      <Toolbar meta={tc("rows", { count: rows.length })}>
        <form>
          {withDue && <input type="hidden" name="view" value="due" />}
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
            <Input name="q" defaultValue={q} placeholder={t("searchPlaceholder")} aria-label={tc("search")} className="h-11 pl-9" />
          </div>
        </form>
      </Toolbar>
      <DataList
        rows={rows}
        rowKey={(c) => c.id}
        href={(c) => `/customers/${c.id}`}
        empty={<EmptyState title={t("empty")} action={<AddCustomerButton shopId={ctx.shop.id} />} />}
        mobile={(c) => ({ title: c.name, subtitle: c.phone, right: c.due ? <Money paisa={c.due} /> : undefined, rightSub: !c.is_active ? t("inactive") : undefined })}
        columns={[
          { key: "name", header: t("name"), cell: (c) => <span className="flex items-center gap-2">{c.name}{!c.is_active && <Badge variant="muted">{t("inactive")}</Badge>}</span> },
          { key: "phone", header: t("phone"), cell: (c) => <span className="font-mono text-xs">{c.phone}</span> },
          { key: "limit", header: t("dueLimit"), align: "right", cell: (c) => (c.due_limit_paisa === null ? t("noLimit") : <Money paisa={c.due_limit_paisa} />) },
          { key: "due", header: t("due"), align: "right", cell: (c) => <Money paisa={c.due} className={c.due > 0 ? "font-semibold text-warning-text" : ""} /> },
        ]}
      />
    </>
  );
}
